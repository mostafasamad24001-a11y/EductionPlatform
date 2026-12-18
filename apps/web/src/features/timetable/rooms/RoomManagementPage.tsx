import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RoomResponse, RoomStatus } from "@education-template/shared";
import { Link } from "react-router";
import "./room-management.css";
import { useRooms } from "./use-rooms";
import { useRoomMutations } from "./use-room-mutations";
import { RoomFormDrawer } from "./RoomFormDrawer";
import { RoomList } from "./RoomList";
import { useTimetableManageGate } from "../timetable-manage-gate";

export function RoomManagementPage() {
  const gate = useTimetableManageGate();
  const scopeKey = [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId].join(":");
  return <RoomManagementScope key={scopeKey} />;
}

function RoomManagementScope() {
  const { t, i18n } = useTranslation("timetable");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<RoomStatus | undefined>();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<RoomResponse | null | undefined>(undefined);
  const [statusError, setStatusError] = useState(false);
  const query = useRooms({ q: q.trim() || undefined, status, limit: 50, offset });
  const mutations = useRoomMutations();
  const rooms = query.data?.rooms ?? [];
  const changeStatus = async (room: RoomResponse) => {
    setStatusError(false);
    try {
      await mutations.update.mutateAsync({ id: room.id, input: { status: room.status === "active" ? "archived" : "active" } });
    } catch {
      setStatusError(true);
    }
  };

  return (
    <div className="room-management-page">
      <header className="room-page-header">
        <nav className="room-breadcrumb" aria-label={t("rooms.breadcrumbLabel")}>
          <Link to="/timetable"><span className="directional-arrow" aria-hidden="true">←</span>{t("navigation.title")}</Link>
          <span aria-hidden="true" className="room-breadcrumb-separator">/</span>
          <span aria-current="page">{t("rooms.title")}</span>
        </nav>
        <div className="room-title-row">
          <div className="room-heading-copy">
            <span className="room-kicker">{t("rooms.workspaceLabel")}</span>
            <h1 id="room-page-title">{t("rooms.title")}</h1>
            <p>{t("rooms.description")}</p>
          </div>
          <button type="button" onClick={() => setEditing(null)} className="room-primary-button">
            <span aria-hidden="true" className="room-add-mark">+</span>{t("rooms.new")}
          </button>
        </div>
      </header>

      <section className="room-directory" aria-label={t("rooms.title")}>
        <div className="room-directory-heading">
          <div>
            <span className="room-section-index">01 <span aria-hidden="true">/</span> {t("rooms.directoryLabel")}</span>
            <h2>{t("rooms.registerTitle")}</h2>
          </div>
          {query.data && !query.isError ? (
            <p className="room-result-count" aria-live="polite">
              <strong>{rooms.length.toLocaleString(i18n.language)}</strong>
              <span>{t("rooms.currentPageCount")}</span>
              {query.data.hasMore ? <span className="room-more-indicator" aria-label={t("rooms.moreAvailable")}>+</span> : null}
            </p>
          ) : null}
        </div>

        <div className="room-toolbar">
          <label className="room-search-field">
            <span className="room-search-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.2 4.2"/></svg>
            </span>
            <input type="search" aria-label={t("rooms.search")} placeholder={t("rooms.searchHint")} value={q}
              onChange={(event) => { setQ(event.target.value); setOffset(0); }} />
            {q ? <button type="button" className="room-clear-search" aria-label={t("actions.clear")} onClick={() => { setQ(""); setOffset(0); }}>×</button> : null}
          </label>
          <label className="room-status-filter">
            <span>{t("rooms.status")}</span>
            <select aria-label={t("rooms.status")} value={status ?? ""}
              onChange={(event) => { setStatus((event.target.value || undefined) as RoomStatus | undefined); setOffset(0); }}>
              <option value="">{t("common.all")}</option>
              <option value="active">{t("status.active")}</option>
              <option value="archived">{t("status.archived")}</option>
            </select>
          </label>
        </div>

        {statusError ? <p className="room-inline-error" role="alert">{t("rooms.statusError")}</p> : null}
        {query.isLoading ? (
          <div className="room-loading-list" aria-label={t("rooms.loading")} aria-busy="true">
            {[0, 1, 2, 3].map((item) => <div className="room-skeleton-row" key={item}><i/><span><i/><i/></span><i/><i/></div>)}
          </div>
        ) : query.isError ? (
          <div className="room-state-panel room-error-state" role="alert">
            <span className="room-state-symbol" aria-hidden="true">!</span>
            <div><h3>{t("rooms.loadError")}</h3><p>{t("rooms.loadErrorHint")}</p></div>
            <button type="button" className="room-text-button" onClick={() => void query.refetch()}>{t("actions.retry")}</button>
          </div>
        ) : rooms.length === 0 ? (
          <div className="room-state-panel room-empty-state">
            <span className="room-empty-illustration" aria-hidden="true"><span/><span/><span/></span>
            <div>
              <h3>{q || status ? t("rooms.noMatchesTitle") : t("rooms.emptyTitle")}</h3>
              <p>{q || status ? t("rooms.noMatchesHint") : t("rooms.emptyHint")}</p>
            </div>
            {!q && !status ? <button type="button" className="room-secondary-button" onClick={() => setEditing(null)}>{t("rooms.new")}</button> : null}
          </div>
        ) : (
          <RoomList rooms={rooms} onEdit={setEditing} onStatus={(room) => void changeStatus(room)}
            pendingRoomId={mutations.update.isPending ? mutations.update.variables?.id : undefined} />
        )}

        <footer className="room-pagination">
          <span className="room-page-label">
            {t("rooms.pageLabel", {
              page: (Math.floor(offset / (query.data?.limit ?? 50)) + 1).toLocaleString(i18n.language),
              limit: query.data?.limit ?? 50,
            })}
          </span>
          <div className="room-page-controls">
            <button type="button" disabled={offset === 0 || query.isFetching} onClick={() => setOffset(Math.max(0, offset - 50))}>
              <span aria-hidden="true" className="directional-arrow">←</span>{t("pagination.previous")}
            </button>
            <button type="button" disabled={!query.data?.hasMore || query.isFetching} onClick={() => setOffset(offset + 50)}>
              {t("pagination.next")}<span aria-hidden="true" className="directional-arrow">→</span>
            </button>
          </div>
        </footer>
      </section>
      {editing !== undefined ? <RoomFormDrawer room={editing ?? undefined} onClose={() => setEditing(undefined)} /> : null}
    </div>
  );
}
