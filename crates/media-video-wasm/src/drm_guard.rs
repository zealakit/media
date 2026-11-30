use zealakit_media_common::error::MediaWasmError;

pub fn check_isobmff_drm(fourcc: &[u8; 4]) -> Result<(), MediaWasmError> {
    if matches!(fourcc, b"encv" | b"enca" | b"sinf" | b"pssh" | b"schm") {
        return Err(MediaWasmError::encrypted_media());
    }
    Ok(())
}

pub fn check_ebml_drm(element_id: u32, content_encoding_type: Option<u64>) -> Result<(), MediaWasmError> {
    if element_id == 0x5035 || content_encoding_type == Some(1) {
        return Err(MediaWasmError::encrypted_media());
    }
    Ok(())
}
