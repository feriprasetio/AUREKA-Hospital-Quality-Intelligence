// Scoped facts only; this preview never grants authorization or validates records.
const WIDTH: usize = 10;
const MAX_LEN: usize = super::MAX_LEN;
/// # Safety
/// ptr refers to a live exclusive alloc_f64 allocation of len values.
/// Status: 0 archived, 1 validated, 2 ready, 3 other.
/// Remaining values encode booleans; review required includes unknown.
#[no_mangle]
pub unsafe extern "C" fn preview_logbook(ptr: *mut f64, len: usize) -> i32 {
    if ptr.is_null() || len < WIDTH || len > MAX_LEN || len % WIDTH != 0 { return 0; }
    let data = std::slice::from_raw_parts_mut(ptr, len);
    let mut counts = [0.0_f64; 10];
    for r in data.chunks_exact(WIDTH) {
        let state = if r[1] != 0.0 || r[0] == 0.0 { continue; }
        else if r[0] == 1.0 { 0 }
        else if r[0] != 2.0 { 1 }
        else if r[2] != 0.0 { 2 }
        else if r[3] == 0.0 { 3 }
        else if r[4] == 0.0 { 4 }
        else if r[5] != 0.0 { 5 }
        else if r[6] != 0.0 { 6 }
        else if r[7] != 0.0 { 7 }
        else if r[8] == 0.0 && r[9] == 0.0 { 8 }
        else { 9 };
        counts[state] += 1.0;
    }
    data[..10].copy_from_slice(&counts);
    1
}
