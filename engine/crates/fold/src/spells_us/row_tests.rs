use super::*;

#[test]
fn a_row_that_lost_a_column_is_dropped() {
    // 172 fields is what a patch that DROPS a column writes, and no client has written it, so it
    // is not a measured width: read, every field after the drop would be one off.
    let mut f = vec!["0".to_string(); 172];
    f[F_NAME] = "Short Row".to_string();
    assert!(parse_spells_us(&f.join("^")).is_empty());
}

#[test]
fn a_row_one_field_shorter_than_that_is_dropped() {
    let f = vec!["0".to_string(); 171];
    assert!(parse_spells_us(&f.join("^")).is_empty());
}

#[test]
fn an_empty_id_is_finite_and_therefore_kept() {
    // `Number('')` is 0, which is finite. A port that used `str::parse` would have dropped
    // these rows silently.
    let table = parse_spells_us(&row(&[(F_ID, ""), (F_NAME, "No Id")]));
    assert_eq!(table.len(), 1);
}

#[test]
fn a_non_numeric_id_is_dropped_and_an_empty_name_is_too() {
    assert!(parse_spells_us(&row(&[(F_ID, "abc"), (F_NAME, "Bad Id")])).is_empty());
    assert!(parse_spells_us(&row(&[(F_ID, "1"), (F_NAME, "")])).is_empty());
    // A whitespace-only name survives the empty-name test and dies at the key test, because
    // `spellCanonKey` trims it to nothing. Two filters, one outcome.
    assert!(parse_spells_us(&row(&[(F_ID, "1"), (F_NAME, "   ")])).is_empty());
}

#[test]
fn empty_lines_are_skipped_and_a_crlf_file_still_parses_its_slots() {
    // Nothing strips `\r`. On a CRLF file it lands on the last field, which is the slots, and
    // `parse_slots`'s own trim absorbs it, so the slot survives.
    let text = format!(
        "\n{}\r\n\n",
        row(&[
            (F_ID, "7"),
            (F_NAME, "Crlf Spell"),
            (F_SLOTS, "1|31|2|0|100|55")
        ])
    );
    let table = parse_spells_us(&text);
    assert_eq!(table.len(), 1);
    assert_eq!(table.values().next().expect("one").level_cap, Some(55.0));
}
