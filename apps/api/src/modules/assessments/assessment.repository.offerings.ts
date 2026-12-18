import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  subject_offerings,
  subjects,
  academic_cohorts,
  academic_terms,
  academic_years,
} from "@education-template/database/schema";
import type { OfferingSummaryRow } from "./assessment.repository.types.js";

const offeringSummarySelect = sql`
  so.id as offering_id,
  so.institution_id as offering_institution_id,
  subj.id as subject_id, subj.name as subject_name, subj.code as subject_code,
  coh.id as cohort_id, coh.name as cohort_name,
  term.id as term_id, term.name as term_name,
  yr.id as year_id, yr.name as year_name,
  so.status as offering_status,
  subj.status as subject_status,
  term.status as term_status,
  yr.status as year_status,
  coh.status as cohort_status
`;

const offeringSummaryFrom = sql`
  ${subject_offerings} so
  INNER JOIN ${subjects} subj ON subj.institution_id = so.institution_id AND subj.id = so.subject_id
  INNER JOIN ${academic_cohorts} coh ON coh.institution_id = so.institution_id AND coh.id = so.academic_cohort_id
  INNER JOIN ${academic_terms} term ON term.institution_id = so.institution_id AND term.id = so.academic_term_id
  INNER JOIN ${academic_years} yr ON yr.institution_id = term.institution_id AND yr.id = term.academic_year_id
`;

export async function findOfferingSummary(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
): Promise<OfferingSummaryRow | null> {
  const rows = await db.execute<OfferingSummaryRow>(sql`
    SELECT ${offeringSummarySelect}
    FROM ${offeringSummaryFrom}
    WHERE so.institution_id = ${institutionId} AND so.id = ${subjectOfferingId}
  `);
  return rows[0] ?? null;
}

export async function findOfferingSummaryForUpdate(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
): Promise<OfferingSummaryRow | null> {
  const rows = await db.execute<OfferingSummaryRow>(sql`
    SELECT ${offeringSummarySelect}
    FROM ${offeringSummaryFrom}
    WHERE so.institution_id = ${institutionId} AND so.id = ${subjectOfferingId}
    FOR UPDATE OF so
  `);
  return rows[0] ?? null;
}

export async function findOfferingSummariesByIds(
  db: DbExecutor,
  institutionId: string,
  offeringIds: string[],
): Promise<OfferingSummaryRow[]> {
  if (offeringIds.length === 0) return [];
  const rows = await db.execute<OfferingSummaryRow>(sql`
    SELECT ${offeringSummarySelect}
    FROM ${offeringSummaryFrom}
    WHERE so.institution_id = ${institutionId} AND so.id = ANY(${offeringIds})
  `);
  return rows;
}

