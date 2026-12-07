#[cfg(feature = "browser-kernels")]
mod realcost;
#[cfg(feature = "browser-kernels")]
mod logbook;

const MAX_LEN: usize = 1_000_000;

pub fn ordered_sum(values: &[f64]) -> f64 {
    let mut sum = 0.0;
    for value in values {
        sum += *value;
    }
    sum
}

// The calling worker or Edge isolate owns the allocation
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

const SPM_MONTH_VALUES: usize = 12 * 6;

/// Accumulate the six SPM metrics for each month across profiles in source order.
/// The result replaces the first profile in the allocation.
///
/// # Safety
/// ptr and len must describe a live, exclusive allocation from alloc_f64.
#[no_mangle]
pub unsafe extern "C" fn rollup_spm(ptr: *mut f64, len: usize) -> i32 {
    if ptr.is_null() || len < SPM_MONTH_VALUES || len > MAX_LEN || len % SPM_MONTH_VALUES != 0 {
        return 0;
    }
    let values = std::slice::from_raw_parts_mut(ptr, len);
    let mut totals = [0.0; SPM_MONTH_VALUES];
    for profile in values.chunks_exact(SPM_MONTH_VALUES) {
        for (total, value) in totals.iter_mut().zip(profile) {
            *total += *value;
        }
    }
    values[..SPM_MONTH_VALUES].copy_from_slice(&totals);
    1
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
