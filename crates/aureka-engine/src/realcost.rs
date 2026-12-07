// Optional browser-only Realcost kernel. The Edge and INM default ABI is unchanged.
const WIDTH: usize = 42;
const MAX_LEN: usize = super::MAX_LEN;

/// # Safety
/// ptr must be a live exclusive allocation of len f64 values from alloc_f64.
/// Each record contains six metadata fields, 18 components and 18 billing values.
/// The first five values receive the results in the same order as the TS adapter.
#[no_mangle]
pub unsafe extern "C" fn reconcile_realcost(ptr: *mut f64, len: usize) -> i32 {
    if ptr.is_null() || len < WIDTH || len > MAX_LEN || len % WIDTH != 0 {
        return 0;
    }
    let data = std::slice::from_raw_parts_mut(ptr, len);
    let mut result = [0.0_f64; 5];
    for row in data.chunks_exact(WIDTH) {
        let mut total = 0.0;
        let mut mismatch = false;
        for i in 0..18 {
            let cost = row[6+i];
            let billing = row[24+i];
            total += cost;
            if row[5] != 0.0 && (billing.is_nan() || (billing-cost).abs() > 1.0) {
                mismatch = true;
            }
        }
        let difference = total-row[0];
        if difference.abs() > 1.0 {
            result[0] += 1.0;
            result[1] += difference;
        }
        if mismatch { result[2] += 1.0; }
        if row[4].is_nan() || (row[4]-row[0]).abs() > 1.0 { result[3] += 1.0; }
        if (row[2]-(row[1]+row[3])).abs() > 1.0 { result[4] += 1.0; }
    }
    data[..5].copy_from_slice(&result);
    1
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reports_missing_billing_and_exact_tolerance() {
        let mut row = [0.0; WIDTH];
        row[0] = 10.0; row[1] = 10.0; row[2] = 11.0;
        row[4] = f64::NAN; row[5] = 1.0;
        row[6] = 8.0; row[24] = f64::NAN;
        unsafe { assert_eq!(reconcile_realcost(row.as_mut_ptr(), row.len()), 1); }
        assert_eq!(&row[..5], &[1.0, -2.0, 1.0, 1.0, 0.0]);
    }
}
