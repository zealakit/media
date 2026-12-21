use core::cell::RefCell;

use crate::error::MediaWasmError;

#[repr(C)]
#[derive(Clone, Copy)]
pub struct ResultHeader {
    pub status: u32,
    pub out_ptr: u32,
    pub out_len: u32,
    pub meta_ptr: u32,
    pub meta_len: u32,
}

struct LastOutput {
    header: ResultHeader,
    out_buf: Vec<u8>,
    meta_buf: Vec<u8>,
}

thread_local! {
    static LAST_OUTPUT: RefCell<LastOutput> = const {
        RefCell::new(LastOutput {
            header: ResultHeader {
                status: 0,
                out_ptr: 0,
                out_len: 0,
                meta_ptr: 0,
                meta_len: 0,
            },
            out_buf: Vec::new(),
            meta_buf: Vec::new(),
        })
    };
}

#[no_mangle]
pub extern "C" fn alloc_bytes(len: u32) -> *mut u8 {
    if len == 0 {
        return core::ptr::NonNull::<u8>::dangling().as_ptr();
    }
    let boxed = vec![0u8; len as usize].into_boxed_slice();
    Box::into_raw(boxed) as *mut u8
}

#[no_mangle]
pub extern "C" fn dealloc_bytes(ptr: *mut u8, len: u32) {
    if len == 0 || ptr.is_null() {
        return;
    }
    // SAFETY: Caller passes pointer/length previously returned by `alloc_bytes`.
    unsafe {
        let slice = core::ptr::slice_from_raw_parts_mut(ptr, len as usize);
        drop(Box::from_raw(slice));
    }
}

pub fn try_with_input_bytes<R>(
    ptr: u32,
    len: u32,
    f: impl FnOnce(&[u8]) -> R,
) -> Result<R, MediaWasmError> {
    if len == 0 {
        return Ok(f(&[]));
    }
    if ptr == 0 || len > i32::MAX as u32 {
        return Err(MediaWasmError::new(
            "MD1004_WASM_TRAP",
            crate::error::MediaDomain::Runtime,
            false,
            "Wasm FFI input pointer is null or length exceeds addressable bounds.",
            serde_json::json!({ "ptr": ptr, "len": len }),
        ));
    }
    #[cfg(target_arch = "wasm32")]
    {
        let mem_bytes = (core::arch::wasm32::memory_size(0) as u64).saturating_mul(65_536);
        let end = u64::from(ptr).checked_add(u64::from(len));
        if end.is_none_or(|e| e > mem_bytes) {
            return Err(MediaWasmError::new(
                "MD1004_WASM_TRAP",
                crate::error::MediaDomain::Runtime,
                false,
                "Wasm FFI input pointer/length out of linear memory bounds.",
                serde_json::json!({ "ptr": ptr, "len": len, "memBytes": mem_bytes }),
            ));
        }
        let slice = core::ptr::slice_from_raw_parts(ptr as *const u8, len as usize);
        // SAFETY: `slice` is non-null, `len <= isize::MAX`, and bounds-checked against linear memory.
        Ok(f(unsafe { &*slice }))
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        Err(MediaWasmError::new(
            "MD1004_WASM_TRAP",
            crate::error::MediaDomain::Runtime,
            false,
            "Wasm FFI pointer dereference is only supported on wasm32 targets.",
            serde_json::json!({ "ptr": ptr, "len": len }),
        ))
    }
}

pub fn with_input_bytes(ptr: u32, len: u32, f: impl FnOnce(&[u8]) -> u32) -> u32 {
    match try_with_input_bytes(ptr, len, f) {
        Ok(code) => code,
        Err(err) => write_err(&err),
    }
}

pub fn write_ok(out: Vec<u8>, meta: Vec<u8>) -> u32 {
    LAST_OUTPUT.with(|cell| {
        let mut state = cell.borrow_mut();
        state.out_buf = out;
        state.meta_buf = meta;
        state.header = ResultHeader {
            status: 0,
            out_ptr: state.out_buf.as_ptr() as usize as u32,
            out_len: state.out_buf.len() as u32,
            meta_ptr: state.meta_buf.as_ptr() as usize as u32,
            meta_len: state.meta_buf.len() as u32,
        };
    });
    0
}

pub const LAST_OUTPUT_SHRINK_THRESHOLD: usize = 4 * 1024 * 1024;

pub fn write_err(err: &MediaWasmError) -> u32 {
    let meta = serde_json::to_vec(err).unwrap_or_else(|_| {
        b"{\"code\":\"MD1004_WASM_TRAP\",\"domain\":\"runtime\",\"recoverable\":false,\"message\":\"Serialization failed\",\"details\":{}}".to_vec()
    });
    LAST_OUTPUT.with(|cell| {
        let mut state = cell.borrow_mut();
        if state.out_buf.capacity() > LAST_OUTPUT_SHRINK_THRESHOLD {
            state.out_buf = Vec::new();
        } else {
            state.out_buf.clear();
        }
        state.meta_buf = meta;
        state.header = ResultHeader {
            status: 1,
            out_ptr: 0,
            out_len: 0,
            meta_ptr: state.meta_buf.as_ptr() as usize as u32,
            meta_len: state.meta_buf.len() as u32,
        };
    });
    1
}

#[no_mangle]
pub extern "C" fn shrink_last_output() {
    LAST_OUTPUT.with(|cell| {
        let mut state = cell.borrow_mut();
        if state.out_buf.capacity() > LAST_OUTPUT_SHRINK_THRESHOLD {
            state.out_buf = Vec::new();
        } else {
            state.out_buf.clear();
        }
        if state.meta_buf.capacity() > LAST_OUTPUT_SHRINK_THRESHOLD {
            state.meta_buf = Vec::new();
        } else {
            state.meta_buf.clear();
        }
        state.header = ResultHeader {
            status: 0,
            out_ptr: 0,
            out_len: 0,
            meta_ptr: 0,
            meta_len: 0,
        };
    });
}

#[no_mangle]
pub extern "C" fn result_header_ptr() -> *const u32 {
    LAST_OUTPUT.with(|cell| {
        let state = cell.borrow();
        core::ptr::addr_of!(state.header) as *const u32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shrink_last_output_releases_large_capacity() {
        let large = vec![1u8; LAST_OUTPUT_SHRINK_THRESHOLD + 1024];
        write_ok(large, b"{}".to_vec());
        LAST_OUTPUT.with(|cell| {
            assert!(cell.borrow().out_buf.capacity() > LAST_OUTPUT_SHRINK_THRESHOLD);
        });
        shrink_last_output();
        LAST_OUTPUT.with(|cell| {
            assert_eq!(cell.borrow().out_buf.capacity(), 0);
        });
    }
}
