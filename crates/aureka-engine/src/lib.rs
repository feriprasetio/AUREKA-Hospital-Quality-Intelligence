const MAX_LEN: usize = 1_000_000;

pub fn ordered_sum(values: &[f64]) -> f64 {
    let mut sum = 0.0;
    for value in values {
        sum += *value;
    }
    sum
}

// ABI is internal to a short-lived browser worker. It owns the allocation
// from alloc_f64 until free_f64, with no other calls or re-entry in between.
#[no_mangle]
pub extern "C" fn alloc_f64(len: usize) -> *mut f64 {
    if len == 0 || len > MAX_LEN {
        return std::ptr::null_mut();
    }
    Box::into_raw(vec![0.0; len].into_boxed_slice()) as *mut f64
}

/// # Safety
/// ptr must be a live allocation from alloc_f64 with exactly len elements.
#[no_mangle]
pub unsafe extern "C" fn sum_f64(ptr: *const f64, len: usize) -> f64 {
    if ptr.is_null() || len == 0 || len > MAX_LEN {
        return 0.0;
    }
    ordered_sum(std::slice::from_raw_parts(ptr, len))
}

/// # Safety
/// ptr and len must match a live allocation from alloc_f64. Free exactly once.
#[no_mangle]
pub unsafe extern "C" fn free_f64(ptr: *mut f64, len: usize) {
    if !ptr.is_null() && len > 0 && len <= MAX_LEN {
        drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ordered_ieee754_addition() {
        assert_eq!(ordered_sum(&[]).to_bits(), 0.0f64.to_bits());
        assert_eq!(ordered_sum(&[1e16, 1.0, -1e16]), 0.0);
        assert_eq!(ordered_sum(&[1.25, 2.5, -0.5]), 3.25);
    }
    #[test]
    fn allocation_round_trip() {
        let ptr = alloc_f64(3);
        assert!(!ptr.is_null());
        unsafe {
            std::slice::from_raw_parts_mut(ptr, 3).copy_from_slice(&[1.0,2.0,3.0]);
            assert_eq!(sum_f64(ptr,3),6.0);
            free_f64(ptr,3);
        }
        assert!(alloc_f64(MAX_LEN+1).is_null());
    }
}
