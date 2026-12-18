import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { requireIdentity } from "../../authorization/require-identity.js";
import { requireTenant } from "../../authorization/require-tenant.js";
import { requireAuthorization } from "../../authorization/require-authorization.js";
import { requirePermission } from "../../authorization/require-permission.js";
import { requireFeature } from "../../authorization/feature-gate.js";
import {
  reportCatalogApiResponseSchema,
  reportOfferingQuerySchema,
  reportOfferingListApiResponseSchema,
  reportOfferingV2QuerySchema,
  reportOfferingListV2ApiResponseSchema,
  reportAttendanceQuerySchema,
  reportAttendanceApiResponseSchema,
  reportAttendanceV2QuerySchema,
  reportAttendanceV2ApiResponseSchema,
  reportAttendanceOwnV2QuerySchema,
  reportAttendanceOwnV2ApiResponseSchema,
  ownAttendanceReportExportQuerySchema,
  reportExportParamsSchema,
  reportExportQuerySchema,
  reportGradeQuerySchema,
  reportGradeApiResponseSchema,
  reportGradeV2QuerySchema,
  reportGradeV2ApiResponseSchema,
  reportAssignmentV2QuerySchema,
  reportAssignmentV2ApiResponseSchema,
  reportAssessmentV2QuerySchema,
  reportAssessmentV2ApiResponseSchema,
} from "@education-template/shared";
import { errorSchemas, toJsonSchema, toJsonSchemaForValidation } from "../../openapi/index.js";
import {
  AppError,
  ForbiddenError,
  RequestValidationError,
} from "../../lib/errors/app-errors.js";
import {
  getReportCatalog,
  listReportOfferingsService,
  listStudentReportOfferingsService,
  getAttendanceReport,
  getAttendanceReportV2,
  getOwnAttendanceReportV2,
  getGradeReport,
  getAssignmentReportV2,
  getAssessmentReportV2,
  ReportDateRangeError,
  ReportResultLimitExceededError,
} from "./report.service.js";
import {
  getOwnAttendanceCsvDownload,
  getStaffReportCsvDownload,
} from "./report-export.service.js";
import { ReportExportTooLargeError } from "./report-export.csv.js";

const base = [requireIdentity, requireTenant, requireAuthorization] as const;
const readBase = [...base, requirePermission("reports.read"), requireFeature("reports")] as const;
const ownAttendanceReadBase = [...base, requirePermission("attendance.read"), requireFeature("reports")] as const;

function reportDateRangeValidationError(message: string): RequestValidationError {
  return new RequestValidationError([{ path: "dateFrom", message }]);
}

const reportErrorResponses = {
  // Tenant pre-handlers can return a domain AppError (without validation
  // details) before query validation runs, so the 400 schema must allow the
  // canonical generic API error envelope as well as structured validation.
  400: errorSchemas.ApiError,
  401: errorSchemas.ApiError,
  403: errorSchemas.ForbiddenError,
  404: errorSchemas.ApiError,
  413: errorSchemas.ApiError,
  429: errorSchemas.RateLimitedError,
  500: errorSchemas.ApiError,
};

const reportExportErrorResponses = {
  ...reportErrorResponses,
  413: errorSchemas.ApiError,
};

function reportExportQueryValidationError(
  path: string,
  message: string,
): RequestValidationError {
  return new RequestValidationError([{ path, message }]);
}

function sendCsvDownload(reply: FastifyReply, download: Awaited<ReturnType<typeof getStaffReportCsvDownload>>) {
  return reply
    .status(200)
    .type("text/csv; charset=utf-8")
    .header("Content-Disposition", `attachment; filename="${download.filename}"`)
    .header("Content-Length", String(download.contentLength))
    .header("Cache-Control", "private, no-store, max-age=0")
    .header("Pragma", "no-cache")
    .header("X-Content-Type-Options", "nosniff")
    .header("X-Report-Key", download.reportKey)
    .header("X-Report-Generated-At", download.generatedAt)
    .header("X-Report-Timezone", download.timezone)
    .send(download.body);
}

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("Cache-Control", "private, no-store, max-age=0");
    reply.header("Pragma", "no-cache");
    return payload;
  });

  app.get(
    "/api/v2/reports/catalog",
    {
      preHandler: [...base, requireFeature("reports")],
      schema: {
        tags: ["Reports"],
        summary: "List Reports V2 definitions available to the current tenant member",
        response: {
          200: toJsonSchema(reportCatalogApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (request.authorization.permissions.has("reports.read")) {
        return reply.status(200).send({ success: true, data: getReportCatalog("staff") });
      }
      if (
        request.authorization.permissions.has("attendance.read") &&
        request.authorization.roles.includes("student")
      ) {
        return reply.status(200).send({ success: true, data: getReportCatalog("student") });
      }
      throw new ForbiddenError(
        "Report catalog is not available to this role",
        "PERMISSION_DENIED",
      );
    },
  );

  app.get(
    "/api/v1/reports/offerings",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "List reportable offerings in the current tenant and resource scope",
        querystring: toJsonSchemaForValidation(reportOfferingQuerySchema),
        response: {
          200: toJsonSchema(reportOfferingListApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportOfferingQuerySchema.parse(request.query);
      const data = await listReportOfferingsService(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        query,
      );
      return reply.status(200).send({
        success: true,
        data: {
          ...data,
          offerings: data.offerings.map(
            ({ academicYearId: _academicYearId, academicYearName: _academicYearName, ...offering }) => offering,
          ),
        },
      });
    },
  );

  app.get(
    "/api/v1/reports/attendance",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "Read the existing attendance report for an authorized offering",
        querystring: toJsonSchemaForValidation(reportAttendanceQuerySchema),
        response: {
          200: toJsonSchema(reportAttendanceApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportAttendanceQuerySchema.parse(request.query);
      const { subjectOfferingId, ...rest } = query;
      const data = await getAttendanceReport(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        subjectOfferingId,
        rest,
      );
      const {
        reportKey: _reportKey,
        effectiveContext: _effectiveContext,
        appliedFilters: _appliedFilters,
        generatedAt: _generatedAt,
        pagination: _pagination,
        summary: _summary,
        ...v1Data
      } = data;
      return reply.status(200).send({ success: true, data: v1Data });
    },
  );

  app.get(
    "/api/v1/reports/grades",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "Read the existing grade report for an authorized offering",
        querystring: toJsonSchemaForValidation(reportGradeQuerySchema),
        response: {
          200: toJsonSchema(reportGradeApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportGradeQuerySchema.parse(request.query);
      const { subjectOfferingId, ...rest } = query;
      const data = await getGradeReport(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        subjectOfferingId,
        rest,
      );
      const {
        reportKey: _reportKey,
        effectiveContext: _effectiveContext,
        appliedFilters: _appliedFilters,
        generatedAt: _generatedAt,
        pagination: _pagination,
        ...v1Data
      } = data;
      return reply.status(200).send({ success: true, data: v1Data });
    },
  );

  app.get(
    "/api/v2/reports/offerings",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "List bounded report offerings with academic-year context",
        querystring: toJsonSchemaForValidation(reportOfferingV2QuerySchema),
        response: {
          200: toJsonSchema(reportOfferingListV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportOfferingV2QuerySchema.parse(request.query);
      const data = await listReportOfferingsService(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        query,
      );
      return reply.status(200).send({ success: true, data });
    },
  );

  app.get(
    "/api/v2/reports/attendance",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "Read attendance facts with explicit academic context and bounded pagination",
        querystring: toJsonSchemaForValidation(reportAttendanceV2QuerySchema),
        response: {
          200: toJsonSchema(reportAttendanceV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportAttendanceV2QuerySchema.parse(request.query);
      const { subjectOfferingId, sortField, sortDirection, ...rest } = query;
      try {
        const data = await getAttendanceReportV2(
          request.tenant.institution.id,
          request.tenant.membership.id,
          request.authorization.permissions,
          subjectOfferingId,
          { ...rest, sort: { field: sortField, direction: sortDirection } },
        );
        return reply.status(200).send({ success: true, data });
      } catch (error) {
        if (error instanceof ReportDateRangeError) {
          throw reportDateRangeValidationError(error.message);
        }
        if (error instanceof ReportResultLimitExceededError) {
          throw new AppError(
            "Narrow the date range or search and try again.",
            "REPORT_RESULT_TOO_LARGE",
            413,
          );
        }
        throw error;
      }
    },
  );

  app.get(
    "/api/v2/reports/attendance/own/offerings",
    {
      preHandler: [...ownAttendanceReadBase],
      schema: {
        tags: ["Reports"],
        summary: "List only offerings in the current student's own active roster",
        querystring: toJsonSchemaForValidation(reportOfferingV2QuerySchema),
        response: {
          200: toJsonSchema(reportOfferingListV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.authorization.roles.includes("student")) {
        throw new ForbiddenError(
          "This report is limited to a student's own attendance",
          "PERMISSION_DENIED",
        );
      }
      const query = reportOfferingV2QuerySchema.parse(request.query);
      const data = await listStudentReportOfferingsService(
        request.tenant.institution.id,
        request.tenant.membership.id,
        query,
      );
      return reply.status(200).send({ success: true, data });
    },
  );

  app.get(
    "/api/v2/reports/attendance/own",
    {
      preHandler: [...ownAttendanceReadBase],
      schema: {
        tags: ["Reports"],
        summary: "Read the authenticated student's own attendance report",
        querystring: toJsonSchemaForValidation(reportAttendanceOwnV2QuerySchema),
        response: {
          200: toJsonSchema(reportAttendanceOwnV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.authorization.roles.includes("student")) {
        throw new ForbiddenError(
          "This report is limited to a student's own attendance",
          "PERMISSION_DENIED",
        );
      }
      const query = reportAttendanceOwnV2QuerySchema.parse(request.query);
      const { subjectOfferingId, ...rest } = query;
      try {
        const data = await getOwnAttendanceReportV2(
          request.tenant.institution.id,
          request.tenant.membership.id,
          subjectOfferingId,
          rest,
        );
        return reply.status(200).send({ success: true, data });
      } catch (error) {
        if (error instanceof ReportDateRangeError) {
          throw reportDateRangeValidationError(error.message);
        }
        if (error instanceof ReportResultLimitExceededError) {
          throw new AppError(
            "Narrow the date range and try again.",
            "REPORT_RESULT_TOO_LARGE",
            413,
          );
        }
        throw error;
      }
    },
  );

  app.get(
    "/api/v2/reports/attendance/own/export",
    {
      preHandler: [...ownAttendanceReadBase, app.applyRateLimitPolicy("EXPENSIVE")],
      schema: {
        tags: ["Reports"],
        summary: "Export the current student's own attendance as a bounded CSV file",
        querystring: toJsonSchemaForValidation(ownAttendanceReportExportQuerySchema),
        response: {
          200: { type: "string", format: "binary" },
          ...reportExportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.authorization.roles.includes("student")) {
        throw new ForbiddenError(
          "This export is limited to a student's own attendance",
          "PERMISSION_DENIED",
        );
      }
      const query = ownAttendanceReportExportQuerySchema.parse(request.query);
      try {
        const download = await getOwnAttendanceCsvDownload({
          institutionId: request.tenant.institution.id,
          studentMembershipId: request.tenant.membership.id,
          query,
        });
        return sendCsvDownload(reply, download);
      } catch (error) {
        if (error instanceof ReportDateRangeError) {
          throw reportDateRangeValidationError(error.message);
        }
        if (error instanceof ReportExportTooLargeError) {
          throw new AppError(
            "Narrow the date range and try exporting again.",
            "EXPORT_TOO_LARGE",
            413,
          );
        }
        throw error;
      }
    },
  );

  app.get(
    "/api/v2/reports/:reportKey/export",
    {
      preHandler: [...readBase, app.applyRateLimitPolicy("EXPENSIVE")],
      schema: {
        tags: ["Reports"],
        summary: "Export an authorized report as a bounded CSV file",
        params: toJsonSchemaForValidation(reportExportParamsSchema),
        querystring: toJsonSchemaForValidation(reportExportQuerySchema),
        response: {
          200: { type: "string", format: "binary" },
          ...reportExportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { reportKey } = reportExportParamsSchema.parse(request.params);
      const query = reportExportQuerySchema.parse(request.query);
      if (reportKey !== "attendance" && (query.dateFrom || query.dateTo)) {
        throw reportExportQueryValidationError(
          "dateFrom",
          "Date filters are only supported for attendance",
        );
      }
      if (reportKey !== "assessments" && query.attemptStatus) {
        throw reportExportQueryValidationError(
          "attemptStatus",
          "Attempt status is only supported for assessment reports",
        );
      }

      try {
        const download = await getStaffReportCsvDownload({
          reportKey,
          institutionId: request.tenant.institution.id,
          callerMembershipId: request.tenant.membership.id,
          permissions: request.authorization.permissions,
          query,
        });
        return sendCsvDownload(reply, download);
      } catch (error) {
        if (error instanceof ReportDateRangeError) {
          throw reportDateRangeValidationError(error.message);
        }
        if (error instanceof ReportExportTooLargeError) {
          throw new AppError(
            "Narrow the report filters and try exporting again.",
            "EXPORT_TOO_LARGE",
            413,
          );
        }
        throw error;
      }
    },
  );

  app.get(
    "/api/v2/reports/grades",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "Read grade facts with explicit academic context and bounded pagination",
        querystring: toJsonSchemaForValidation(reportGradeV2QuerySchema),
        response: {
          200: toJsonSchema(reportGradeV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportGradeV2QuerySchema.parse(request.query);
      const { subjectOfferingId, sortField, sortDirection, ...rest } = query;
      const data = await getGradeReport(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        subjectOfferingId,
        { ...rest, sort: { field: sortField, direction: sortDirection } },
      );
      return reply.status(200).send({ success: true, data });
    },
  );

  app.get(
    "/api/v2/reports/assignments",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "Read assignment and submission records for an authorized offering",
        querystring: toJsonSchemaForValidation(reportAssignmentV2QuerySchema),
        response: {
          200: toJsonSchema(reportAssignmentV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportAssignmentV2QuerySchema.parse(request.query);
      const { subjectOfferingId, sortField, sortDirection, ...rest } = query;
      const data = await getAssignmentReportV2(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        subjectOfferingId,
        { ...rest, sort: { field: sortField, direction: sortDirection } },
      );
      return reply.status(200).send({ success: true, data });
    },
  );

  app.get(
    "/api/v2/reports/assessments",
    {
      preHandler: [...readBase],
      schema: {
        tags: ["Reports"],
        summary: "Read stored assessment attempt records for an authorized offering",
        querystring: toJsonSchemaForValidation(reportAssessmentV2QuerySchema),
        response: {
          200: toJsonSchema(reportAssessmentV2ApiResponseSchema),
          ...reportErrorResponses,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = reportAssessmentV2QuerySchema.parse(request.query);
      const { subjectOfferingId, sortField, sortDirection, ...rest } = query;
      const data = await getAssessmentReportV2(
        request.tenant.institution.id,
        request.tenant.membership.id,
        request.authorization.permissions,
        subjectOfferingId,
        { ...rest, sort: { field: sortField, direction: sortDirection } },
      );
      return reply.status(200).send({ success: true, data });
    },
  );
}
