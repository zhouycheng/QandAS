-- The original type totals check was unnamed. Match its expression, not its generated suffix.
DO $$
DECLARE
    old_totals name;
BEGIN
    IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='practice_result'::regclass
                   AND attname='document_count' AND NOT attisdropped) THEN
        SELECT conname INTO STRICT old_totals FROM pg_constraint
        WHERE conrelid='practice_result'::regclass AND contype='c'
          AND pg_get_expr(conbin, conrelid)='(total_count = (objective_count + short_answer_count))';

        ALTER TABLE question_revision DROP CONSTRAINT question_revision_type_check,
            ADD CONSTRAINT question_revision_type_check CHECK(type IN
                ('SINGLE_CHOICE','MULTIPLE_CHOICE','TRUE_FALSE','FILL_BLANK','SHORT_ANSWER','READING','MARKDOWN')) NOT VALID;
        ALTER TABLE practice_item DROP CONSTRAINT practice_item_outcome_check,
            ADD CONSTRAINT practice_item_outcome_check CHECK(outcome IN
                ('CORRECT','WRONG','UNANSWERED','SELF_RATED','READ')) NOT VALID;
        EXECUTE format('ALTER TABLE practice_result DROP CONSTRAINT %I', old_totals);
        ALTER TABLE practice_result ADD COLUMN document_count integer NOT NULL DEFAULT 0,
            ADD CONSTRAINT practice_result_document_count_check CHECK(document_count>=0) NOT VALID,
            ADD CONSTRAINT practice_result_type_totals CHECK(total_count=objective_count+short_answer_count+document_count) NOT VALID;
    END IF;
END $$;
ALTER TABLE question_revision VALIDATE CONSTRAINT question_revision_type_check;
ALTER TABLE practice_item VALIDATE CONSTRAINT practice_item_outcome_check;
ALTER TABLE practice_result VALIDATE CONSTRAINT practice_result_document_count_check;
ALTER TABLE practice_result VALIDATE CONSTRAINT practice_result_type_totals;
