use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Shape {
    Full,
    Majzu,
    Mashtur,
    Manhuk,
    Ahadh,
    Maqtu,
    Mukhalla,
    Khabab,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PartKind {
    First,
    Second,
}

#[derive(Debug, thiserror::Error)]
pub enum MetersError {
    #[error("meters.json does not parse: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("meters.json names foot {0}, which it does not define")]
    UnknownFoot(String),
    #[error("meters.json names variation {variation} of foot {foot}, which it does not define")]
    UnknownVariation { foot: String, variation: String },
    #[error("meters.json gives variation {0} a pattern that is not made of 0 and 1")]
    BadPattern(String),
    #[error("meters.json has more forms or trie nodes than fit in u32")]
    TooLarge,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Form {
    pub(crate) meter: String,
    pub(crate) shape: Shape,
    pub(crate) shape_slug: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct FootUse {
    pub(crate) foot: String,
    pub(crate) foot_name: String,
    pub(crate) variation: String,
    pub(crate) pattern: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Accept {
    pub(crate) form: usize,
    pub(crate) cost: u16,
    pub(crate) feet: Vec<FootUse>,
}

#[derive(Debug, Default)]
struct Node {
    children: [Option<u32>; 2],
    accepts: Vec<Accept>,
}

#[derive(Debug, Default)]
pub(crate) struct Trie {
    nodes: Vec<Node>,
}

impl Trie {
    pub(crate) const ROOT: u32 = 0;

    fn new() -> Self {
        Self {
            nodes: vec![Node::default()],
        }
    }

    pub(crate) fn step(&self, node: u32, bit: char) -> Option<u32> {
        let slot = match bit {
            '0' => 0,
            '1' => 1,
            _ => return None,
        };
        let node = self.nodes.get(usize::try_from(node).ok()?)?;
        node.children.get(slot).copied().flatten()
    }

    pub(crate) fn accepts(&self, node: u32) -> &[Accept] {
        usize::try_from(node)
            .ok()
            .and_then(|index| self.nodes.get(index))
            .map_or(&[], |node| node.accepts.as_slice())
    }

    fn insert(&mut self, pattern: &str, accept: Accept) -> Result<(), MetersError> {
        let mut current: usize = 0;
        for bit in pattern.chars() {
            let slot = match bit {
                '0' => 0,
                '1' => 1,
                _ => return Err(MetersError::BadPattern(pattern.to_string())),
            };
            let existing = self
                .nodes
                .get(current)
                .and_then(|node| node.children.get(slot).copied().flatten());
            current = match existing {
                Some(next) => usize::try_from(next).map_err(|_| MetersError::TooLarge)?,
                None => {
                    let next = self.nodes.len();
                    let id = u32::try_from(next).map_err(|_| MetersError::TooLarge)?;
                    self.nodes.push(Node::default());
                    if let Some(child) = self
                        .nodes
                        .get_mut(current)
                        .and_then(|node| node.children.get_mut(slot))
                    {
                        *child = Some(id);
                    }
                    next
                }
            };
        }
        let Some(node) = self.nodes.get_mut(current) else {
            return Err(MetersError::TooLarge);
        };
        match node
            .accepts
            .iter_mut()
            .find(|existing| existing.form == accept.form)
        {
            Some(existing) if existing.cost > accept.cost => *existing = accept,
            Some(_) => {}
            None => node.accepts.push(accept),
        }
        Ok(())
    }
}

#[derive(serde::Deserialize)]
struct FootDefinition {
    name: String,
    variations: BTreeMap<String, String>,
}

#[derive(serde::Deserialize)]
struct PositionDefinition {
    foot: String,
    variations: BTreeMap<String, u16>,
}

#[derive(serde::Deserialize)]
struct FormDefinition {
    shape: Shape,
    #[serde(default)]
    shape_slug: Option<String>,
    first: Vec<PositionDefinition>,
    second: Vec<PositionDefinition>,
}

#[derive(serde::Deserialize)]
struct MeterDefinition {
    slug: String,
    forms: Vec<FormDefinition>,
}

#[derive(serde::Deserialize)]
struct FreeVerseDefinition {
    meter: String,
    foot: String,
    inner: BTreeMap<String, u16>,
    end: BTreeMap<String, u16>,
}

pub(crate) const INNER_FOOT: usize = 0;
pub(crate) const LINE_END_FOOT: usize = 1;

#[derive(Debug, Default)]
pub(crate) struct FreeMeter {
    pub(crate) meter: String,
    pub(crate) foot: String,
    pub(crate) trie: Trie,
}

#[derive(serde::Deserialize)]
struct MetersFile {
    feet: BTreeMap<String, FootDefinition>,
    free_verse: Vec<FreeVerseDefinition>,
    nabati_templates: Vec<NabatiTemplate>,
    meters: Vec<MeterDefinition>,
    prefer_on_tie: Vec<TiePreference>,
    shape_rows: BTreeMap<String, String>,
}

#[derive(serde::Deserialize)]
struct NabatiTemplate {
    number: String,
    meter: String,
    syllables: String,
}

const ONE_PART_VARIANT_COST: u16 = 1;

fn template_patterns(syllables: &str) -> Result<Vec<(String, u16)>, MetersError> {
    let mut patterns = vec![(String::new(), 0_u16)];
    let mut optional = false;
    for symbol in syllables.chars() {
        let choices: &[(&str, u16)] = match symbol {
            '(' => {
                optional = true;
                continue;
            }
            ')' => continue,
            '+' if optional => &[("10", 0), ("", ONE_PART_VARIANT_COST)],
            '-' if optional => &[("1", 0), ("", ONE_PART_VARIANT_COST)],
            '+' => &[("10", 0)],
            '-' => &[("1", 0)],
            '1' => &[("10", 0), ("1", ONE_PART_VARIANT_COST)],
            _ => return Err(MetersError::BadPattern(syllables.to_string())),
        };
        optional = false;
        patterns = patterns
            .iter()
            .flat_map(|(pattern, cost)| {
                choices.iter().map(move |(bits, extra)| {
                    (format!("{pattern}{bits}"), cost.saturating_add(*extra))
                })
            })
            .collect();
    }
    Ok(patterns)
}

#[derive(Debug, Clone, serde::Deserialize)]
struct TiePreference {
    winner: String,
    over: Vec<String>,
}

struct Expansion {
    pattern: String,
    cost: u16,
    feet: Vec<FootUse>,
}

fn expand(
    positions: &[PositionDefinition],
    feet: &BTreeMap<String, FootDefinition>,
) -> Result<Vec<Expansion>, MetersError> {
    let mut expansions = vec![Expansion {
        pattern: String::new(),
        cost: 0,
        feet: Vec::new(),
    }];
    for position in positions {
        let definition = feet
            .get(&position.foot)
            .ok_or_else(|| MetersError::UnknownFoot(position.foot.clone()))?;
        let mut next = Vec::new();
        for (variation, cost) in &position.variations {
            let pattern = definition.variations.get(variation).ok_or_else(|| {
                MetersError::UnknownVariation {
                    foot: position.foot.clone(),
                    variation: variation.clone(),
                }
            })?;
            for expansion in &expansions {
                let mut used = expansion.feet.clone();
                used.push(FootUse {
                    foot: position.foot.clone(),
                    foot_name: definition.name.clone(),
                    variation: variation.clone(),
                    pattern: pattern.clone(),
                });
                next.push(Expansion {
                    pattern: format!("{}{pattern}", expansion.pattern),
                    cost: expansion.cost.saturating_add(*cost),
                    feet: used,
                });
            }
        }
        expansions = next;
    }
    Ok(expansions)
}

#[derive(Debug, Default)]
pub(crate) struct Meters {
    forms: Vec<Form>,
    shape_rows: BTreeMap<String, String>,
    prefer_on_tie: Vec<TiePreference>,
    first: Trie,
    second: Trie,
    free_verse: Vec<FreeMeter>,
}

fn free_meter(
    definition: &FreeVerseDefinition,
    feet: &BTreeMap<String, FootDefinition>,
) -> Result<FreeMeter, MetersError> {
    let foot = feet
        .get(&definition.foot)
        .ok_or_else(|| MetersError::UnknownFoot(definition.foot.clone()))?;
    let mut trie = Trie::new();
    for (kind, variations) in [
        (INNER_FOOT, &definition.inner),
        (LINE_END_FOOT, &definition.end),
    ] {
        for (variation, cost) in variations {
            let pattern =
                foot.variations
                    .get(variation)
                    .ok_or_else(|| MetersError::UnknownVariation {
                        foot: definition.foot.clone(),
                        variation: variation.clone(),
                    })?;
            trie.insert(
                pattern,
                Accept {
                    form: kind,
                    cost: *cost,
                    feet: vec![FootUse {
                        foot: definition.foot.clone(),
                        foot_name: foot.name.clone(),
                        variation: variation.clone(),
                        pattern: pattern.clone(),
                    }],
                },
            )?;
        }
    }
    Ok(FreeMeter {
        meter: definition.meter.clone(),
        foot: definition.foot.clone(),
        trie,
    })
}

impl Meters {
    pub(crate) fn load() -> Result<Self, MetersError> {
        let file: MetersFile = serde_json::from_str(include_str!("../meters.json"))?;
        let mut meters = Self::build(&file, &file.meters)?;
        meters.free_verse = file
            .free_verse
            .iter()
            .map(|definition| free_meter(definition, &file.feet))
            .collect::<Result<_, _>>()?;
        Ok(meters)
    }

    pub(crate) fn load_nabati() -> Result<Self, MetersError> {
        let file: MetersFile = serde_json::from_str(include_str!("../meters.json"))?;
        let mut meters = Self::build(&file, &[])?;
        for template in &file.nabati_templates {
            let id = meters.forms.len();
            meters.forms.push(Form {
                meter: template.meter.clone(),
                shape: Shape::Full,
                shape_slug: None,
            });
            let foot = format!("qalib{}", template.number);
            for (pattern, cost) in template_patterns(&template.syllables)? {
                let mut endings = vec![(pattern.clone(), String::from("salim"))];
                if pattern.ends_with("10") {
                    endings.push((format!("{pattern}0"), String::from("salim_overlong")));
                }
                for (bits, variation) in endings {
                    for trie in [&mut meters.first, &mut meters.second] {
                        trie.insert(
                            &bits,
                            Accept {
                                form: id,
                                cost,
                                feet: vec![FootUse {
                                    foot: foot.clone(),
                                    foot_name: template.syllables.clone(),
                                    variation: variation.clone(),
                                    pattern: bits.clone(),
                                }],
                            },
                        )?;
                    }
                }
            }
        }
        Ok(meters)
    }

    fn build(file: &MetersFile, definitions: &[MeterDefinition]) -> Result<Self, MetersError> {
        let mut meters = Self {
            forms: Vec::new(),
            shape_rows: file.shape_rows.clone(),
            prefer_on_tie: file.prefer_on_tie.clone(),
            first: Trie::new(),
            second: Trie::new(),
            free_verse: Vec::new(),
        };
        for meter in definitions {
            for form in &meter.forms {
                let id = meters.forms.len();
                meters.forms.push(Form {
                    meter: meter.slug.clone(),
                    shape: form.shape,
                    shape_slug: form.shape_slug.clone(),
                });
                for (positions, trie) in [
                    (&form.first, &mut meters.first),
                    (&form.second, &mut meters.second),
                ] {
                    for expansion in expand(positions, &file.feet)? {
                        trie.insert(
                            &expansion.pattern,
                            Accept {
                                form: id,
                                cost: expansion.cost,
                                feet: expansion.feet,
                            },
                        )?;
                    }
                }
            }
        }
        Ok(meters)
    }

    pub(crate) fn trie(&self, kind: PartKind) -> &Trie {
        match kind {
            PartKind::First => &self.first,
            PartKind::Second => &self.second,
        }
    }

    pub(crate) fn free_verse(&self) -> &[FreeMeter] {
        &self.free_verse
    }

    pub(crate) fn free_verse_slugs(&self) -> Vec<&str> {
        self.free_verse
            .iter()
            .map(|meter| meter.meter.as_str())
            .collect()
    }

    pub(crate) fn form(&self, id: usize) -> Option<&Form> {
        self.forms.get(id)
    }

    pub(crate) fn family_of<'a>(&'a self, slug: &'a str) -> Option<&'a str> {
        if let Some(family) = self.shape_rows.get(slug) {
            return Some(family.as_str());
        }
        self.forms
            .iter()
            .find(|form| form.meter == slug)
            .map(|form| form.meter.as_str())
    }

    pub(crate) fn meter_slugs(&self) -> Vec<&str> {
        let mut slugs: Vec<&str> = self.forms.iter().map(|form| form.meter.as_str()).collect();
        slugs.sort_unstable();
        slugs.dedup();
        slugs
    }

    pub(crate) fn produces(&self, slug: &str) -> bool {
        self.forms
            .iter()
            .any(|form| form.meter == slug || form.shape_slug.as_deref() == Some(slug))
    }

    pub(crate) fn preferred_on_tie(&self, tied: &[String]) -> Option<String> {
        if tied.len() < 2 {
            return None;
        }
        self.prefer_on_tie
            .iter()
            .find(|preference| {
                tied.contains(&preference.winner)
                    && tied
                        .iter()
                        .all(|meter| meter == &preference.winner || preference.over.contains(meter))
            })
            .map(|preference| preference.winner.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const METERS_TABLE_SLUGS: [&str; 44] = [
        "almudare",
        "almuqtadab",
        "alhazaj",
        "alkamil",
        "almujtath",
        "alwafir",
        "almadid",
        "altawil",
        "alsarie",
        "almunsarih",
        "almutadarak",
        "almutakarib",
        "alrajz",
        "alkhafif",
        "alramal",
        "albasit",
        "ahdhalkamil",
        "ahdhalwafir",
        "alkhabab",
        "aldubayt",
        "almashub",
        "almawaliya",
        "almuwashshah",
        "tafilaalrajaz",
        "tafilaalramal",
        "tafilaalkamil",
        "tafilaalmutaqarib",
        "silsila",
        "shirtafila",
        "ammi",
        "majzualbasit",
        "majzualkhafif",
        "majzualrajaz",
        "majzualramal",
        "majzualkamil",
        "majzualmutaqarib",
        "majzualmadid",
        "majzualwafir",
        "mukhallaalbasit",
        "mashturalrajaz",
        "mashturalsari",
        "maqtualkamil",
        "manhukalmutadarik",
        "ghayrmaruf",
    ];

    fn accepts(meters: &Meters, kind: PartKind, bits: &str) -> Vec<(String, Vec<String>)> {
        let trie = meters.trie(kind);
        let mut node = Trie::ROOT;
        for bit in bits.chars() {
            match trie.step(node, bit) {
                Some(next) => node = next,
                None => return Vec::new(),
            }
        }
        trie.accepts(node)
            .iter()
            .map(|accept| {
                (
                    meters.form(accept.form).unwrap().meter.clone(),
                    accept
                        .feet
                        .iter()
                        .map(|foot| format!("{}/{}", foot.foot, foot.variation))
                        .collect(),
                )
            })
            .collect()
    }

    fn nabati_meters_at(bits: &str) -> Vec<String> {
        let meters = Meters::load_nabati().unwrap();
        let mut found: Vec<String> = accepts(&meters, PartKind::First, bits)
            .into_iter()
            .map(|(meter, feet)| format!("{meter} {}", feet.join(" ")))
            .collect();
        found.sort();
        found
    }

    #[test]
    fn nabati_template_66_is_almashub() {
        assert_eq!(
            nabati_meters_at("101011010101101011010"),
            vec!["almashub qalib66/salim"]
        );
    }

    #[test]
    fn a_nabati_syllable_marked_either_may_be_long_or_short() {
        assert!(
            nabati_meters_at("1011010110101101010")
                .contains(&"almutadarak qalib07/salim".to_string())
        );
        assert!(
            nabati_meters_at("101101011010110110")
                .contains(&"almutadarak qalib07/salim".to_string())
        );
    }

    #[test]
    fn a_nabati_syllable_in_parentheses_may_be_dropped() {
        assert!(nabati_meters_at("10101101011010").contains(&"albasit qalib31/salim".to_string()));
        assert!(nabati_meters_at("101011010110110").contains(&"albasit qalib31/salim".to_string()));
    }

    #[test]
    fn a_nabati_variant_that_one_hemistich_takes_costs_one() {
        assert_eq!(
            template_patterns("+1(-)").unwrap(),
            vec![
                (String::from("10101"), 0),
                (String::from("1010"), 1),
                (String::from("1011"), 1),
                (String::from("101"), 2),
            ]
        );
    }

    #[test]
    fn a_nabati_hemistich_may_end_on_an_overlong_syllable() {
        assert_eq!(
            nabati_meters_at("1010110101011010110100"),
            vec!["almashub qalib66/salim_overlong"]
        );
    }

    #[test]
    fn meters_json_loads_the_sixteen_classical_meters() {
        let meters = Meters::load().unwrap();
        let slugs: std::collections::BTreeSet<&str> = meters
            .forms
            .iter()
            .map(|form| form.meter.as_str())
            .collect();
        assert_eq!(slugs.len(), 16);
    }

    #[test]
    fn every_meter_and_shape_slug_is_a_row_of_the_meters_table() {
        let meters = Meters::load().unwrap();
        for form in &meters.forms {
            assert!(
                METERS_TABLE_SLUGS.contains(&form.meter.as_str()),
                "{}",
                form.meter
            );
            if let Some(slug) = &form.shape_slug {
                assert!(METERS_TABLE_SLUGS.contains(&slug.as_str()), "{slug}");
            }
        }
    }

    #[test]
    fn the_first_part_of_imru_al_qays_is_tawil_with_its_feet_named() {
        let meters = Meters::load().unwrap();
        let found = accepts(&meters, PartKind::First, "11010110101011010110110");
        assert_eq!(
            found,
            vec![(
                "altawil".to_string(),
                vec![
                    "faulun/salim".to_string(),
                    "mafailun/salim".to_string(),
                    "faulun/salim".to_string(),
                    "mafailun/qabd".to_string(),
                ]
            )]
        );
    }

    #[test]
    fn kamil_with_idmar_in_every_foot_is_also_rajaz() {
        let meters = Meters::load().unwrap();
        let mut found: Vec<String> = accepts(&meters, PartKind::First, "101011010101101010110")
            .into_iter()
            .map(|(meter, _)| meter)
            .collect();
        found.sort();
        found.dedup();
        assert_eq!(found, vec!["alkamil".to_string(), "alrajz".to_string()]);
    }

    #[test]
    fn a_shape_row_belongs_to_its_family() {
        let meters = Meters::load().unwrap();
        assert_eq!(meters.family_of("majzualramal"), Some("alramal"));
        assert_eq!(meters.family_of("altawil"), Some("altawil"));
        assert_eq!(meters.family_of("almuwashshah"), None);
    }

    #[test]
    fn every_shape_row_is_a_row_of_the_meters_table() {
        let meters = Meters::load().unwrap();
        for (row, family) in &meters.shape_rows {
            assert!(METERS_TABLE_SLUGS.contains(&row.as_str()), "{row}");
            assert!(METERS_TABLE_SLUGS.contains(&family.as_str()), "{family}");
        }
    }

    #[test]
    fn only_the_meters_and_shapes_with_a_form_are_produced() {
        let meters = Meters::load().unwrap();
        assert!(meters.produces("alkamil"));
        assert!(meters.produces("majzualkamil"));
        assert!(!meters.produces("alkhabab"));
        assert!(!meters.produces("maqtualkamil"));
    }

    #[test]
    fn the_qat_of_mustafilun_is_mafulun() {
        let meters = Meters::load().unwrap();
        let found = accepts(&meters, PartKind::Second, "10101101010110101010");
        assert!(
            found.iter().any(|(meter, _)| meter == "alrajz"),
            "{found:?}"
        );
    }

    #[test]
    fn the_qat_of_mutafailun_is_failatun() {
        let meters = Meters::load().unwrap();
        let found = accepts(&meters, PartKind::Second, "11101101110110111010");
        assert!(
            found.iter().any(|(meter, _)| meter == "alkamil"),
            "{found:?}"
        );
    }

    #[test]
    fn a_pattern_that_no_meter_allows_is_rejected() {
        let meters = Meters::load().unwrap();
        assert!(accepts(&meters, PartKind::First, "1111111").is_empty());
    }
}
