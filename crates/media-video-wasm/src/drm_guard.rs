use zealakit_media_common::error::MediaWasmError;

pub fn check_isobmff_drm(fourcc: &[u8; 4]) -> Result<(), MediaWasmError> {
    if matches!(fourcc, b"encv" | b"enca" | b"sinf" | b"pssh" | b"schm") {
        return Err(MediaWasmError::encrypted_media());
    }
    Ok(())
}

pub fn check_ebml_drm(element_id: u32, val: Option<u64>) -> Result<(), MediaWasmError> {
    match element_id {
        0x5035 | 0x47E2 => Err(MediaWasmError::encrypted_media()),
        0x5033 if val == Some(1) => Err(MediaWasmError::encrypted_media()),
        0x47E1 if val.is_some_and(|v| v != 0) => Err(MediaWasmError::encrypted_media()),
        _ => Ok(()),
    }
}
