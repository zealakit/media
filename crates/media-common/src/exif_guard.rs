pub const MAX_IFD_DEPTH: usize = 16;
pub const MAX_IFD_TAGS: usize = 512;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExifSummary {
    pub orientation: u8,
    pub has_exif: bool,
    pub has_gps: bool,
}

impl Default for ExifSummary {
    fn default() -> Self {
        Self {
            orientation: 1,
            has_exif: false,
            has_gps: false,
        }
    }
}

fn read_u16(bytes: &[u8], offset: usize, little_endian: bool) -> Option<u16> {
    let slice = bytes.get(offset..offset.checked_add(2)?)?;
    Some(if little_endian {
        u16::from_le_bytes([slice[0], slice[1]])
    } else {
        u16::from_be_bytes([slice[0], slice[1]])
    })
}

fn read_u32(bytes: &[u8], offset: usize, little_endian: bool) -> Option<u32> {
    let slice = bytes.get(offset..offset.checked_add(4)?)?;
    Some(if little_endian {
        u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]])
    } else {
        u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]])
    })
}

pub fn parse_exif_summary(tiff: &[u8]) -> ExifSummary {
    let mut summary = ExifSummary::default();
    if tiff.len() < 8 {
        return summary;
    }
    let little_endian = match &tiff[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return summary,
    };
    if read_u16(tiff, 2, little_endian) != Some(0x002A) {
        return summary;
    }
    let Some(first_offset) = read_u32(tiff, 4, little_endian) else {
        return summary;
    };
    summary.has_exif = true;

    let mut visited: Vec<u32> = Vec::new();
    let mut total_tags: usize = 0;
    let mut current_offset = first_offset;

    for _depth in 0..MAX_IFD_DEPTH {
        if current_offset == 0 || visited.contains(&current_offset) {
            break;
        }
        visited.push(current_offset);

        let off = current_offset as usize;
        let Some(entry_count) = read_u16(tiff, off, little_endian) else {
            break;
        };

        let mut i = 0usize;
        while i < entry_count as usize && total_tags < MAX_IFD_TAGS {
            total_tags += 1;
            let entry_off = match off.checked_add(2).and_then(|v| v.checked_add(i * 12)) {
                Some(v) => v,
                None => break,
            };
            let Some(tag) = read_u16(tiff, entry_off, little_endian) else {
                break;
            };
            match tag {
                0x0112 => {
                    if let Some(val) = read_u16(tiff, entry_off + 8, little_endian) {
                        if (1..=8).contains(&val) {
                            summary.orientation = val as u8;
                        }
                    }
                }
                0x8825 => {
                    summary.has_gps = true;
                }
                _ => {}
            }
            i += 1;
        }

        let next_ptr_off = match off
            .checked_add(2)
            .and_then(|v| v.checked_add((entry_count as usize) * 12))
        {
            Some(v) => v,
            None => break,
        };
        match read_u32(tiff, next_ptr_off, little_endian) {
            Some(next) if next != 0 => current_offset = next,
            _ => break,
        }
    }

    summary
}
