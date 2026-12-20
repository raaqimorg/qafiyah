pub const ID: &str = "id";
pub const PRIMARY_ID: &str = "primary_id";
pub const IS_PRIMARY: &str = "is_primary";
pub const VIEWER_COUNT: &str = "viewer_count";
pub const ERA_RANK: &str = "era_rank";
pub const POEM_COUNT: &str = "poem_count";
pub const NAME_SORT: &str = "name_sort";

#[cfg(test)]
mod tests {
    use tantivy::schema::{FieldType, Schema};

    use super::*;
    use crate::{poems_schema, poets_schema};

    fn field_type(schema: &Schema, name: &str) -> FieldType {
        let field = schema
            .get_field(name)
            .unwrap_or_else(|_| panic!("{name} is a field"));
        let entry = schema.get_field_entry(field);
        assert!(entry.is_fast(), "{name} is a fast field");
        entry.field_type().clone()
    }

    #[test]
    fn each_fast_field_name_is_a_fast_field_of_its_index() {
        let (poems, _) = poems_schema();
        let (poets, _) = poets_schema();
        for schema in [&poems, &poets] {
            assert!(matches!(field_type(schema, ID), FieldType::I64(_)));
        }
        assert!(matches!(field_type(&poems, PRIMARY_ID), FieldType::I64(_)));
        assert!(matches!(field_type(&poems, IS_PRIMARY), FieldType::Bool(_)));
        assert!(matches!(
            field_type(&poems, VIEWER_COUNT),
            FieldType::I64(_)
        ));
        assert!(matches!(field_type(&poems, ERA_RANK), FieldType::U64(_)));
        assert!(matches!(field_type(&poets, POEM_COUNT), FieldType::I64(_)));
        assert!(matches!(field_type(&poets, NAME_SORT), FieldType::Str(_)));
    }
}
