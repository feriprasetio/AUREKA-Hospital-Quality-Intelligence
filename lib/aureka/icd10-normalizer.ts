export const ICD10_CODE = /^[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?$/
export type Mapping = { code: string; name: string }
export type Status = 'recorded' | 'mapped' | 'override' | 'suggested' | 'unmapped'
export type Role = 'primary' | 'secondary' | 'suggested' | 'unspecified'
export type Diagnosis = Mapping & { status: Status; role: Role; segments: string[] }

type Entry = Mapping & { aliases: string[]; scope: string }
function entry(code: string, name: string, aliases: string, scope = 'all'): Entry {
  return { code, name, aliases: aliases.split('|'), scope }
}

const dictionary = [
  entry('P07.1', 'Other low birth weight', 'bblr|berat bayi lahir rendah|low birth weight', 'newborn'),
  entry('P07.0', 'Extremely low birth weight', 'bblasr|berat bayi lahir amat sangat rendah', 'newborn'),
  entry('P05.9', 'Slow fetal growth, unspecified', 'kmk|iugr|sga|kecil masa kehamilan|intrauterine growth restriction', 'newborn'),
  entry('P08.0', 'Exceptionally large baby', 'makrosomia|macrosomia', 'newborn'),
  entry('P59.9', 'Neonatal jaundice, unspecified', 'hiperbilirubinemia|ikterus|ikterus neonatorum|neonatal jaundice|jaundice', 'newborn'),
  entry('P22.1', 'Transient tachypnoea of newborn', 'ttn|transient tachypnea|takipnea transien', 'newborn'),
  entry('P22.0', 'Respiratory distress syndrome of newborn', 'rds|hmd|respiratory distress syndrome|hyaline membrane disease', 'newborn'),
  entry('P24.0', 'Neonatal aspiration of meconium', 'mas|aspirasi mekonium|meconium aspiration', 'newborn'),
  entry('P21.9', 'Birth asphyxia, unspecified', 'asfiksia|asfiksia neonatorum|birth asphyxia', 'newborn'),
  entry('P36.9', 'Bacterial sepsis of newborn, unspecified', 'sn|sepsis|sepsis neonatorum|neonatal sepsis', 'newborn'),
  entry('P39.9', 'Infection specific to the perinatal period, unspecified', 'infeksi neonatorum|infeksi perinatal|neonatal infection', 'newborn'),
  entry('P70.4', 'Other neonatal hypoglycaemia', 'hipoglikemia|hipoglikemia neonatorum|neonatal hipoglikemia', 'newborn'),
  entry('R17', 'Unspecified jaundice', 'ikterus|jaundice', 'general'),
  entry('A41.9', 'Sepsis, unspecified organism', 'sepsis', 'general'),
  entry('E16.2', 'Hypoglycaemia, unspecified', 'hipoglikemia', 'general'),
  entry('O14.1', 'Severe pre-eclampsia', 'peb|preeklampsia berat|severe preeclampsia'),
  entry('O15.9', 'Eclampsia, unspecified as to time period', 'eklampsia|eclampsia'),
  entry('O42.9', 'Premature rupture of membranes, unspecified', 'kpd|prom|ketuban pecah dini|premature rupture of membranes'),
  entry('O72.1', 'Other immediate postpartum haemorrhage', 'hpp|pph|hap|perdarahan pasca salin|postpartum hemorrhage'),
  entry('O34.2', 'Maternal care due to uterine scar from previous surgery', 'bsc|bekas sc|riwayat sc|uterine scar'),
  entry('O00.9', 'Ectopic pregnancy, unspecified', 'kehamilan ektopik|ectopic pregnancy'),
  entry('O21.0', 'Mild hyperemesis gravidarum', 'heg'),
  entry('O82.9', 'Delivery by caesarean section, unspecified', 'sc|sectio caesarea|caesarean section', 'general'),
  entry('D56.1', 'Beta thalassaemia', 'thalassemia beta mayor|thalassemia mayor|beta thalassemia'),
  entry('D56.9', 'Thalassaemia, unspecified', 'thalassemia'),
  entry('D64.9', 'Anaemia, unspecified', 'anemia|anemia gravis|anemia normositik|anemia mikrositik'),
  entry('E83.1', 'Disorders of iron metabolism', 'hemosiderosis|iron overload|kelebihan besi'),
  entry('D69.3', 'Idiopathic thrombocytopenic purpura', 'itp|idiopathic thrombocytopenic purpura'),
  entry('D69.6', 'Thrombocytopenia, unspecified', 'trombositopenia|thrombocytopenia'),
  entry('E11.9', 'Type 2 diabetes mellitus without complications', 'dmt2|niddm|dm tipe 2|diabetes mellitus tipe 2|diabetes melitus tipe 2'),
  entry('E14.9', 'Unspecified diabetes mellitus without complications', 'dm|diabetes mellitus|diabetes melitus'),
  entry('E11.1', 'Type 2 diabetes mellitus with ketoacidosis', 'dm tipe 2 dengan ketoasidosis|dmt2 dengan kad'),
  entry('E14.1', 'Unspecified diabetes mellitus with ketoacidosis', 'kad|dka|ketoasidosis diabetikum|diabetic ketoacidosis'),
  entry('I10', 'Essential (primary) hypertension', 'ht|htn|hipertensi|tekanan darah tinggi'),
  entry('I50.9', 'Heart failure, unspecified', 'chf|adhf|hf|gagal jantung|congestive heart failure'),
  entry('I21.9', 'Acute myocardial infarction, unspecified', 'ami|infark miokard akut|acute myocardial infarction'),
  entry('I20.0', 'Unstable angina', 'uap|angina pektoris tidak stabil|unstable angina'),
  entry('I25.9', 'Chronic ischaemic heart disease, unspecified', 'cad|pjk|ihd|penyakit jantung koroner|coronary artery disease'),
  entry('N18.9', 'Chronic kidney disease, unspecified', 'ckd|pgk|ggk|gagal ginjal kronik|penyakit ginjal kronik|chronic kidney disease'),
  entry('N17.9', 'Acute kidney failure, unspecified', 'aki|gga|gagal ginjal akut|acute kidney injury'),
  entry('K21.9', 'Gastro-oesophageal reflux disease without oesophagitis', 'gerd|gastroesophageal reflux|refluks gastroesofageal'),
  entry('K30', 'Functional dyspepsia', 'dispepsia|dyspepsia|sindrom dispepsia'),
  entry('K29.7', 'Gastritis, unspecified', 'gastritis'),
  entry('K92.2', 'Gastrointestinal haemorrhage, unspecified', 'psmba|psmab|ugib|perdarahan saluran cerna'),
  entry('K74.6', 'Other and unspecified cirrhosis of liver', 'sh|lc|cirrhosis hepatis|cirrhosis hati'),
  entry('R10.4', 'Other and unspecified abdominal pain', 'colic abdomen|kolik abdomen|nyeri abdomen|abdominal pain'),
  entry('E87.6', 'Hypokalaemia', 'hipokalemia'),
  entry('E87.1', 'Hypo-osmolality and hyponatraemia', 'hiponatremia'),
  entry('E86', 'Volume depletion', 'dehidrasi|dehidrasi ringan sedang|dehidrasi berat'),
  entry('A91', 'Dengue haemorrhagic fever', 'dbd|dhf|dss|demam berdarah dengue|dengue hemoragik'),
  entry('A90', 'Dengue fever', 'df|demam dengue|dengue fever'),
  entry('A01.0', 'Typhoid fever', 'tfd|demam tifoid|tifoid|tifoid demam'),
  entry('A09', 'Gastroenteritis and colitis of infectious or unspecified origin', 'gea|ge|gastroenteritis akut'),
  entry('N39.0', 'Urinary tract infection, site not specified', 'isk|uti|infeksi saluran kemih|urinary tract infection'),
  entry('J18.9', 'Pneumonia, unspecified organism', 'cap|hap|pneumonia|pneumonia bilateral|community acquired pneumonia|hospital acquired pneumonia|hap pneumonia|pneumonia hap'),
  entry('J18.1', 'Lobar pneumonia, unspecified organism', 'pneumonia lobaris|pneumonia lobaris bilateral|lobar pneumonia'),
  entry('J18.0', 'Bronchopneumonia, unspecified organism', 'bp|bronkopneumonia'),
  entry('J44.9', 'Chronic obstructive pulmonary disease, unspecified', 'ppok|copd|penyakit paru obstruktif kronik'),
  entry('J45.9', 'Asthma, unspecified', 'asma|asma bronkiale|asthma'),
  entry('J90', 'Pleural effusion, not elsewhere classified', 'efusi pleura|pleura effusion'),
  entry('J06.9', 'Acute upper respiratory infection, unspecified', 'ispa|uri|infeksi saluran pernapasan akut'),
  entry('U07.1', 'COVID-19, virus identified', 'covid-19|covid 19'),
  entry('I61.9', 'Intracerebral haemorrhage, unspecified', 'sh|ich|stroke hemoragik|perdarahan intraserebral'),
  entry('I63.9', 'Cerebral infarction, unspecified', 'snh|stroke non hemoragik|stroke iskemik|infark serebri|cva infark'),
  entry('R56.0', 'Febrile convulsions', 'kds|kdk|kejang demam sederhana|kejang demam kompleks|kejang demam'),
  entry('R56.8', 'Other and unspecified convulsions', 'kejang'),
  entry('G40.9', 'Epilepsy, unspecified', 'epilepsi|epilepsy'),
  entry('K35.9', 'Acute appendicitis, unspecified', 'apendisitis akut|apendisitis'),
  entry('K40.9', 'Unilateral or unspecified inguinal hernia', 'hil|him|hernia inguinalis'),
  entry('K56.6', 'Other and unspecified intestinal obstruction', 'ileus obstruktif|obstruksi usus'),
  entry('K81.0', 'Acute cholecystitis', 'kolesistitis akut|acute cholecystitis'),
  entry('N40', 'Hyperplasia of prostate', 'bph|benign prostatic hyperplasia|pembesaran prostat'),
  entry('S06.0', 'Concussion', 'ckr|cedera kepala ringan|commotio cerebri'),
  entry('S06.9', 'Intracranial injury, unspecified', 'cks|ckb|cedera kepala sedang|cedera kepala berat'),
  entry('K80.2', 'Calculus of gallbladder without cholecystitis', 'kolelitiasis|batu empedu'),
  entry('N20.0', 'Calculus of kidney', 'nefrolitiasis|batu ginjal'),
  entry('N13.3', 'Other and unspecified hydronephrosis', 'hidronefrosis'),
  entry('L02.9', 'Cutaneous abscess, furuncle and carbuncle, unspecified', 'abses kutis|karbunkel'),
  entry('L03.9', 'Cellulitis, unspecified', 'selulitis'),
  entry('T14.1', 'Open wound of unspecified body region', 'vl|vulnus laceratum|luka robek'),
]

const typo = new Map(Object.entries({
  trasnfusi: 'transfusi', transfus: 'transfusi', thallasemia: 'thalassemia', thalasemia: 'thalassemia',
  thalassaemia: 'thalassemia', talasemia: 'thalassemia', hiperbillirubinemia: 'hiperbilirubinemia',
  hiperbilirubinemi: 'hiperbilirubinemia', hyperbilirubinemia: 'hiperbilirubinemia', ikterik: 'ikterus',
  icterus: 'ikterus', appendisitis: 'apendisitis', apendiksitis: 'apendisitis',
  appendicitis: 'apendisitis', pneumoni: 'pneumonia', bronchopneumonia: 'bronkopneumonia',
  bronkopneumoni: 'bronkopneumonia', effusi: 'efusi', pleural: 'pleura', hipoglikemi: 'hipoglikemia',
  hypoglycemia: 'hipoglikemia', hypoglycaemia: 'hipoglikemia', hypertensi: 'hipertensi',
  hypertension: 'hipertensi', hipokalemi: 'hipokalemia', hypokalemia: 'hipokalemia',
  hiponatremi: 'hiponatremia', hyponatremia: 'hiponatremia', dehydrasi: 'dehidrasi',
  dehydration: 'dehidrasi', sirosis: 'cirrhosis', cholelithiasis: 'kolelitiasis', cholecystitis: 'kolesistitis', nephrolithiasis: 'nefrolitiasis',
  hydronephrosis: 'hidronefrosis', hemorrhagic: 'hemoragik', haemorrhagic: 'hemoragik',
  ischemic: 'iskemik', febris: 'demam', typhoid: 'tifoid', cellulitis: 'selulitis', 'β': 'beta',
}))

export const diagnosisKey = (text: string) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
const dictionaryNames = new Map(dictionary.map(({ code, name }) => [code, name]))
export const codeName = (code: string) => dictionaryNames.get(code) ?? `Kode ICD-10 ${code}`

// These short birth descriptors help split a chain but need further coding context.
const shortAliases = new Set(['bblc', 'cb', 'smk', 'bblsr', 'bmk', 'lga',
  ...dictionary.flatMap(({ aliases }) => aliases.filter(a => /^[a-z]{2,5}$/.test(a))),
])
const differential = /^(?:(?:dd|diagnos[ai]s? banding|suspek|susp|obs|observasi|kemungkinan|e\.?c)(?:[ \t]*[/:.][ \t]*|[ \t]+)|\?\s*)/i
const documentedRole = /^diagnos[ai]s?\s+(utama|primer|sekunder)\s*:\s*/i
const noise = /\s*\b(?:pro\s+(?:transfusi|trasnfusi|transfus|fototerapi|operasi|op|sc|sectio|kuret(?:ase)?|hd|hemodialisis|hemodialisa|kemoterapi|biopsi|endoskopi|usg|ct\s*scan|ekg|echo|tindakan|rawat\s*inap)|atas\s+indikasi|a\/i|dengan\s+indikasi|rencana|plan|post[-\s]+(?:op|sc|kuret|hd)|in\s+chelation|on\s+therapy|hari\s+ke[-\s]*\d+|h-\d+)\b.*$/i
const diagnosisLabel = /^(?:diagnos[ai]s?(?: kerja)?|dx)\s*:\s*/i
const negated = /\b(?:tidak\s+ada|tanpa\s+bukti|negatif|disangkal|bukan|tanpa|no\s+evidence\s+of|riwayat)\b/i

function splitSegments(sentence: string) {
  return sentence.split(/(?:\s+[-–—]\s+|(?:^|\n)\s*[-–—•]\s*|[;\n+&]+|(?<!\d),|,(?!\d)|[ \t]+dan[ \t]+|[ \t]+(?=dd(?:[ \t/:.]|$))|(?:^|\s)\d+[.)]\s+)/gi)
    .flatMap(group => {
      const first = group.trim()
      const alternatives = differential.test(first)
      return first.split(/(?<!\bdd[ \t]*)(?<!\d)(?<!\ba)\/(?!\d)/gi)
        .map(text => ({ text: text.trim(), alternatives })).filter(segment => segment.text)
    })
}

function boundedDistance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + Number(a[i - 1] !== b[j - 1]))
    }
    if (Math.min(...row) > max) return max + 1
    previous = row
  }
  return previous[b.length]
}

function normalize(text: string) {
  return diagnosisKey(text).replace(/pre-eklampsia/g, 'preeklampsia').replace(/non-hemoragik/g, 'non hemoragik')
    .replace(/\bthalassemia b\b/g, 'thalassemia beta')
    .replace(/[()[\]:.]/g, ' ').trim().split(/\s+/).map(word => typo.get(word) ?? word).join(' ')
}

function indexDictionary(scope: string) {
  const exact = new Map<string, Entry[]>()
  const phrases = new Map<number, { row: Entry; parts: string[] }[]>()
  for (const row of dictionary.filter(row => row.scope === 'all' || row.scope === scope)) {
    for (const alias of row.aliases) {
      const entries = exact.get(alias) ?? []
      entries.push(row)
      exact.set(alias, entries)
      const parts = alias.split(' ')
      if (!parts.some(part => part.length >= 6)) continue
      const sameLength = phrases.get(parts.length) ?? []
      sameLength.push({ row, parts })
      phrases.set(parts.length, sameLength)
    }
  }
  return { exact, phrases }
}

function findMapping(text: string, scoped: ReturnType<typeof indexDictionary>) {
  const exact = scoped.exact.get(text) ?? []
  if (exact.length) return { entry: exact.length === 1 ? exact[0] : undefined, suggested: false }
  if (negated.test(text)) return { suggested: false }

  // Compare whole phrases of the same length. Every changed word must be long enough.
  const words = text.split(' ')
  if (words.length > 8 || words.some(word => word.length > 40)) return { suggested: false }
  let distance = Infinity
  const closest = new Map<string, Entry>()
  for (const { row, parts } of scoped.phrases.get(words.length) ?? []) {
    let score = 0
    for (const [index, word] of words.entries()) {
      const part = parts[index]
      if (word === part) continue
      if (Math.min(word.length, part.length) < 6) { score = Infinity; break }
      const max = Math.min(word.length, part.length) >= 9 ? 2 : 1
      const cost = boundedDistance(word, part, max)
      if (cost > max) { score = Infinity; break }
      score += cost
    }
    if (score > 2 || score > distance) continue
    if (score < distance) { closest.clear(); distance = score }
    closest.set(row.code, row)
  }
  return { entry: closest.size === 1 ? closest.values().next().value : undefined, suggested: closest.size === 1 }
}

const scopedDictionaries = {
  newborn: indexDictionary('newborn'),
  general: indexDictionary('general'),
}

export function parseStackedDpjpDiagnosis(sentence: string | null, options: {
  unit?: string; explicitIcd10?: string | null; primaryDiagnosis?: string | null; overrides?: ReadonlyMap<string, Mapping>
} = {}): Diagnosis[] {
  const newborn = /perina|neonat|\bnicu\b|\bbayi\b/i.test(options.unit ?? '')
  const scope = newborn ? 'newborn' : 'general'
  const scoped = scopedDictionaries[scope]
  const primary = diagnosisKey(options.primaryDiagnosis ?? '')
  const roleFor = (raw: string): Role => primary && diagnosisKey(raw) === primary ? 'primary' : 'unspecified'
  const items = new Map<string, Diagnosis>()
  const ranking: Record<Status, number> = { unmapped: 0, suggested: 1, mapped: 2, override: 3, recorded: 4 }
  function add(item: Diagnosis) {
    const key = item.code === 'UNMAPPED' ? `UNMAPPED:${normalize(item.name)}` : item.code
    const previous = items.get(key)
    if (!previous) { items.set(key, item); return }
    const winner = ranking[item.status] > ranking[previous.status] ? item : previous
    const role = item.role === 'primary' || previous.role === 'primary' ? 'primary'
      : item.role === 'secondary' || previous.role === 'secondary' ? 'secondary' : winner.role
    items.set(key, { ...winner, role, segments: [...new Set([...previous.segments, ...item.segments])] })
  }

  const explicitCodes = (options.explicitIcd10 ?? '').toUpperCase().split(/[\s;,/+&]+/).filter(code => ICD10_CODE.test(code))
  for (const code of explicitCodes) add({ code, name: codeName(code), status: 'recorded', role: 'unspecified', segments: [] })

  function parseSegment(raw: string, role: Role, suggested = false) {
    const prefix = raw.match(differential)?.[0] ?? ''
    suggested ||= Boolean(prefix)
    const cleaned = raw.slice(prefix.length).replace(diagnosisLabel, '').replace(noise, '').trim()
    if (!/[\p{L}\p{N}]/u.test(cleaned)) return
    const tokens = cleaned.split(/\s+/)
    const override = options.overrides?.get(diagnosisKey(raw))
    const normalized = normalize(cleaned)
    const isShort = (token: string) => shortAliases.has(token.toLowerCase())
    if (!override && tokens.length > 1 && !scoped.exact.has(normalized) && !negated.test(normalized)) {
      const firstText = tokens.findIndex(token => !isShort(token))
      let lastText = tokens.length - 1
      while (lastText >= 0 && isShort(tokens[lastText])) lastText--
      let parts: string[] | undefined
      if (firstText === -1) {
        parts = tokens
      } else {
        // A mixed stack must contain a complete known phrase beside the acronym chain.
        const withoutSuffix = tokens.slice(0, lastText + 1).join(' ')
        const withoutPrefix = tokens.slice(firstText).join(' ')
        const middle = tokens.slice(firstText, lastText + 1).join(' ')
        const known = (text: string) => scoped.exact.get(normalize(text))?.length === 1
        if (lastText < tokens.length - 1 && known(withoutSuffix)) parts = [withoutSuffix, ...tokens.slice(lastText + 1)]
        else if (firstText > 0 && known(withoutPrefix)) parts = [...tokens.slice(0, firstText), withoutPrefix]
        else if ((firstText > 0 || lastText < tokens.length - 1) && known(middle)) {
          parts = [...tokens.slice(0, firstText), middle, ...tokens.slice(lastText + 1)]
        }
      }
      if (parts) {
        parts.forEach((part, index) => parseSegment(index === 0 ? prefix + part : part, roleFor(part), suggested))
        return
      }
    }
    const code = cleaned.toUpperCase()
    if (!override && ICD10_CODE.test(code)) {
      add({ code, name: codeName(code), status: suggested ? 'suggested' : 'recorded',
        role: suggested ? 'suggested' : role, segments: [raw] })
      return
    }
    const match = override ? undefined : findMapping(normalized, scoped)
    const mapping = override ?? match?.entry
    const review = suggested || match?.suggested
    add({
      code: mapping?.code ?? 'UNMAPPED', name: mapping?.name ?? cleaned,
      role: suggested || (match?.suggested && role === 'unspecified') ? 'suggested' : role,
      status: !mapping ? 'unmapped' : review ? 'suggested' : override ? 'override' : 'mapped',
      segments: [raw],
    })
  }

  for (const { text, alternatives } of splitSegments(sentence ?? '')) {
    const marker = text.match(documentedRole)
    const raw = text.replace(documentedRole, '')
    const role = marker ? (/sekunder/i.test(marker[1]) ? 'secondary' : 'primary')
      : roleFor(raw)
    parseSegment(raw, role, alternatives)
  }
  return [...items.values()].map(item => item.segments.length ? item : { ...item, segments: [item.code] })
}

export type Episode = {
  id: string
  room_id: number
  unit: string
  diagnosis: string | null
  no_rm: string | null
  los_days: number | null
  explicit_icd10: string | null
  primary_diagnosis: string | null
}
export type ParsedEpisode = { episode: Episode; items: Diagnosis[] }
export function parseEpisode(episode: Episode, overrides?: ReadonlyMap<string, Mapping>): ParsedEpisode {
  return {
    episode,
    items: parseStackedDpjpDiagnosis(episode.diagnosis, {
      unit: episode.unit, explicitIcd10: episode.explicit_icd10, primaryDiagnosis: episode.primary_diagnosis, overrides,
    }),
  }
}

type Variant = { raw: string; roomId: number; unit: string; count: number; sample: ParsedEpisode }
export type Group = {
  key: string; code: string; name: string; count: number; percent: number; avgLos: number | null; dominantUnit: string
  statuses: Status[]; variants: Variant[]; episodes: { episode: Episode; role: Role; status: Status }[]
}

export function aggregateEpisodesToIcd10(parsed: ParsedEpisode[], scope: 'all' | 'primary', status: Status | 'all') {
  const groups = new Map<string, { group: Group; units: Map<string, number>; variants: Map<string, Variant>; los: number; losN: number }>()
  let total = 0
  for (const sample of parsed) {
    const { episode, items } = sample
    for (const item of items) {
      if (scope === 'primary' && item.role !== 'primary') continue
      if (status !== 'all' && item.status !== status) continue
      total++
      const key = item.code === 'UNMAPPED' ? `UNMAPPED:${normalize(item.name)}` : item.code
      let data = groups.get(key)
      if (!data) {
        data = { group: { key, code: item.code, name: item.name, count: 0, percent: 0, avgLos: null, dominantUnit: '-', statuses: [], variants: [], episodes: [] }, units: new Map(), variants: new Map(), los: 0, losN: 0 }
        groups.set(key, data)
      }
      data.group.count++
      if (!data.group.statuses.includes(item.status)) data.group.statuses.push(item.status)
      const unit = episode.unit || 'Tidak tercatat'
      data.units.set(unit, (data.units.get(unit) ?? 0) + 1)
      if (episode.los_days !== null && Number.isFinite(episode.los_days) && episode.los_days >= 0) {
        data.los += episode.los_days
        data.losN++
      }
      if (data.group.episodes.length < 100) data.group.episodes.push({ episode, role: item.role, status: item.status })
      for (const raw of item.segments) {
        const variantKey = JSON.stringify([episode.room_id, raw])
        const variant = data.variants.get(variantKey)
        if (variant) variant.count++
        else data.variants.set(variantKey, { raw, roomId: episode.room_id, unit, count: 1, sample })
      }
    }
  }
  return [...groups.values()].map(({ group, units, variants, los, losN }) => ({
    ...group,
    percent: group.count / total * 100,
    avgLos: losN ? los / losN : null,
    dominantUnit: [...units].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'))[0]?.[0] ?? '-',
    variants: [...variants.values()].sort((a, b) => b.count - a.count),
  })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}
