use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

fn json(value: &impl Serialize) -> Result<JsValue, JsValue> {
    value
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(Into::into)
}

fn invalid_input() -> JsValue {
    JsValue::from_str("Input mesin AUREKA tidak sesuai kontrak.")
}

#[derive(Default, Serialize)]
struct Reconciliation {
    component_total_mismatch_count: u32,
    component_total_mismatch_amount: f64,
    c2_billing_group_mismatch_count: u32,
    c2_total_tarif_mismatch_count: u32,
    total_tarif_vs_package_mismatch_count: u32,
}

// Each row contains five tariff fields followed by 18 component amounts and
// their 18 corresponding C2 amounts. NaN marks missing C2 evidence.
#[wasm_bindgen]
pub fn reconcile_realcost(rows: &[f64]) -> Result<JsValue, JsValue> {
    let mut rows = rows.chunks_exact(42);
    if !rows.remainder().is_empty() {
        return Err(invalid_input());
    }
    let mut out = Reconciliation::default();
    for row in &mut rows {
        let tarif_rs = row[0];
        let difference = row[6..24].iter().sum::<f64>() - tarif_rs;
        if difference.abs() > 1.0 {
            out.component_total_mismatch_count += 1;
            out.component_total_mismatch_amount += difference;
        }
        if row[5] != 0.0
            && row[6..24]
                .iter()
                .zip(&row[24..42])
                .any(|(cost, billing)| billing.is_nan() || (cost - billing).abs() > 1.0)
        {
            out.c2_billing_group_mismatch_count += 1;
        }
        if row[4].is_nan() || (row[4] - tarif_rs).abs() > 1.0 {
            out.c2_total_tarif_mismatch_count += 1;
        }
        if (row[2] - (row[1] + row[3])).abs() > 1.0 {
            out.total_tarif_vs_package_mismatch_count += 1;
        }
    }
    json(&out)
}

#[derive(Default)]
struct Bucket {
    numerator: f64,
    denominator: f64,
    values: Vec<f64>,
    target_met: u32,
    target_total: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Measurement {
    numerator: f64,
    denominator: f64,
    rate: Option<f64>,
    mean: Option<f64>,
    target_attainment: Option<f64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IndicatorSummary {
    monthly: Vec<Measurement>,
    annual: Measurement,
    monthly_mean_rate: Option<f64>,
    assessed_value: Option<f64>,
}

fn percentage(numerator: f64, denominator: f64) -> f64 {
    (numerator / denominator) * 100.0
}

fn attainment(met: u32, total: u32) -> Option<f64> {
    (total != 0).then(|| percentage(met.into(), total.into()))
}

fn round2(value: f64) -> f64 {
    let scaled = value * 100.0;
    let floor = scaled.floor();
    if scaled < 0.0 && scaled >= -0.5 {
        return -0.0;
    }
    (if scaled - floor >= 0.5 {
        floor + 1.0
    } else {
        floor
    }) / 100.0
}

fn mean(values: impl Iterator<Item = f64>) -> Option<f64> {
    let (sum, count) = values.fold((0.0, 0u32), |(sum, count), value| (sum + value, count + 1));
    (count != 0).then(|| sum / f64::from(count))
}

fn measurement(
    numerator: f64,
    denominator: f64,
    mean: Option<f64>,
    target_attainment: Option<f64>,
    continuous: bool,
    annual: bool,
) -> Measurement {
    let rate = if continuous {
        target_attainment
    } else if denominator > 0.0 || (annual && denominator != 0.0 && !denominator.is_nan()) {
        Some(percentage(numerator, denominator))
    } else {
        None
    };
    Measurement {
        numerator,
        denominator,
        rate: rate.map(round2),
        mean: mean.map(round2),
        target_attainment: target_attainment.map(round2),
    }
}

// Observations are already resolved against the active profile and its target.
// Columns are month, numerator, denominator, value, target-met (0 or 1).
#[wasm_bindgen]
pub fn summarize_indicator(
    rows: &[f64],
    continuous: bool,
    use_attainment: bool,
) -> Result<JsValue, JsValue> {
    let mut rows = rows.chunks_exact(5);
    if !rows.remainder().is_empty() {
        return Err(invalid_input());
    }
    let mut buckets: [Bucket; 12] = Default::default();
    for row in &mut rows {
        if row[0].fract() != 0.0 || !(1.0..=12.0).contains(&row[0]) {
            return Err(invalid_input());
        }
        let bucket = &mut buckets[row[0] as usize - 1];
        bucket.numerator += row[1];
        bucket.denominator += row[2];
        if !row[3].is_nan() {
            bucket.values.push(row[3]);
        }
        if !row[4].is_nan() {
            bucket.target_total += 1;
            bucket.target_met += u32::from(row[4] == 1.0);
        }
    }
    let monthly: Vec<_> = buckets
        .iter()
        .map(|b| {
            measurement(
                b.numerator,
                b.denominator,
                mean(b.values.iter().copied()),
                attainment(b.target_met, b.target_total),
                continuous,
                false,
            )
        })
        .collect();
    let numerator = buckets.iter().map(|b| b.numerator).sum::<f64>();
    let denominator = buckets.iter().map(|b| b.denominator).sum::<f64>();
    let annual_mean = mean(buckets.iter().flat_map(|b| b.values.iter().copied()));
    let annual_attainment = attainment(
        buckets.iter().map(|b| b.target_met).sum(),
        buckets.iter().map(|b| b.target_total).sum(),
    );
    let assessed_value = if continuous {
        if use_attainment {
            annual_attainment
        } else {
            annual_mean
        }
    } else {
        (denominator != 0.0 && !denominator.is_nan()).then(|| percentage(numerator, denominator))
    };
    let annual = measurement(
        numerator,
        denominator,
        annual_mean,
        annual_attainment,
        continuous,
        true,
    );
    let monthly_mean_rate = mean(monthly.iter().filter_map(|m| m.rate)).map(round2);
    json(&IndicatorSummary {
        monthly,
        annual,
        monthly_mean_rate,
        assessed_value,
    })
}

#[derive(Deserialize)]
struct LogbookEvidence {
    status: String,
    archived: bool,
    review_required: Option<bool>,
    has_record_date: bool,
    active_room: bool,
    response_pending: bool,
    profile_mismatch: bool,
    source_warning: bool,
    has_response_evidence: bool,
    verified_provider_day: bool,
}

#[derive(Deserialize)]
struct LogbookBatch {
    year: u32,
    room_id: Option<f64>,
    records: Vec<LogbookEvidence>,
}

#[derive(Serialize)]
struct StateCount {
    state: &'static str,
    count: u32,
}

#[derive(Serialize)]
struct LogbookPreview {
    year: u32,
    room_id: Option<f64>,
    total: u32,
    eligible: u32,
    validated: u32,
    states: Vec<StateCount>,
}

// Keep precedence aligned with aureka_quality.bulk_validation_readiness.
// Evidence comes from already scoped records. The RPC still owns validation.
fn readiness(row: &LogbookEvidence) -> Option<&'static str> {
    match row.status.as_str() {
        _ if row.archived || row.status == "archived" => None,
        "validated" => Some("validated"),
        status if status != "ready" => Some("not_ready"),
        _ if row.review_required != Some(false) => Some("record_review_required"),
        _ if !row.has_record_date => Some("missing_record_date"),
        _ if !row.active_room => Some("inactive_room"),
        _ if row.response_pending => Some("response_pending"),
        _ if row.profile_mismatch => Some("profile_mismatch"),
        _ if row.source_warning => Some("source_warning"),
        _ if !row.has_response_evidence && !row.verified_provider_day => {
            Some("missing_response_evidence")
        }
        _ => Some("eligible"),
    }
}

#[wasm_bindgen]
pub fn preview_logbook(input: JsValue) -> Result<JsValue, JsValue> {
    let batch: LogbookBatch = serde_wasm_bindgen::from_value(input)?;
    let mut counts = std::collections::BTreeMap::new();
    for state in batch.records.iter().filter_map(readiness) {
        *counts.entry(state).or_insert(0) += 1;
    }
    json(&LogbookPreview {
        year: batch.year,
        room_id: batch.room_id,
        total: counts.values().sum(),
        eligible: *counts.get("eligible").unwrap_or(&0),
        validated: *counts.get("validated").unwrap_or(&0),
        states: counts
            .into_iter()
            .map(|(state, count)| StateCount { state, count })
            .collect(),
    })
}
