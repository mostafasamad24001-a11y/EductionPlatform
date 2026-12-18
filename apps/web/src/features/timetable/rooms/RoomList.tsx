import type { RoomResponse } from "@education-template/shared";
import { useTranslation } from "react-i18next";
export function RoomList({ rooms, onEdit, onStatus, pendingRoomId }: { rooms: RoomResponse[]; onEdit: (room: RoomResponse) => void; onStatus: (room: RoomResponse) => void; pendingRoomId?: string }) {
  const { t } = useTranslation("timetable");
  return (
      <div className="room-list-wrap" role="table" aria-label={t("rooms.registerTitle")} aria-colcount={5}>
      <div className="room-list-columns" role="rowgroup">
        <div role="row">
          <span id="room-col-name" role="columnheader">{t("rooms.roomColumn")}</span>
          <span id="room-col-code" role="columnheader">{t("rooms.code")}</span>
          <span id="room-col-location" role="columnheader">{t("rooms.locationColumn")}</span>
          <span id="room-col-status" role="columnheader">{t("rooms.status")}</span>
          <span id="room-col-actions" role="columnheader">{t("rooms.actionsColumn")}</span>
        </div>
      </div>
      <ul className="room-list" role="rowgroup">
        {rooms.map((room) => (
          <li key={room.id} role="row" className={`room-list-item${room.status === "archived" ? " is-archived" : ""}`}>
            <div role="cell" aria-labelledby={`room-col-name room-name-${room.id}`} className="room-identity-cell">
              <span className={`room-row-mark${room.status === "archived" ? " is-archived" : ""}`} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M4.5 20V7.5L12 4l7.5 3.5V20M3 20h18M8 10h2m4 0h2M8 14h2m4 0h2M10 20v-3h4v3"/></svg>
              </span>
              <div className="room-name-block"><p id={`room-name-${room.id}`} dir="auto" className="room-name">{room.name}</p><p className="room-mobile-code">{room.code ? <bdi dir="ltr">{room.code}</bdi> : <span>{t("rooms.noCode")}</span>}</p></div>
            </div>
            <div role="cell" aria-labelledby={`room-col-code room-code-${room.id}`} className="room-code-cell" dir="ltr">{room.code ? <bdi id={`room-code-${room.id}`}>{room.code}</bdi> : <span id={`room-code-${room.id}`}>{t("rooms.noCode")}</span>}</div>
            <div role="cell" aria-labelledby={`room-col-location room-location-${room.id}`} className="room-location-cell" dir="auto">
              <span id={`room-location-${room.id}`}>
              {room.building || room.floor ? <>{room.building ? <bdi dir="auto">{room.building}</bdi> : null}{room.building && room.floor ? <span className="room-location-divider" aria-hidden="true">·</span> : null}{room.floor ? <bdi dir="auto">{room.floor}</bdi> : null}</> : <span className="room-muted">{t("rooms.noDetails")}</span>}
              </span>
            </div>
            <div role="cell" aria-labelledby={`room-col-status room-status-${room.id}`} className="room-status-cell"><span id={`room-status-${room.id}`} className={`room-status-pill ${room.status === "active" ? "is-active" : "is-archived"}`}><i aria-hidden="true"/>{room.status === "active" ? t("status.active") : t("status.archived")}</span></div>
            <div role="cell" aria-labelledby={`room-col-actions room-name-${room.id}`} className="room-actions-cell">
              <button type="button" className="room-edit-action" onClick={() => onEdit(room)}>{t("actions.edit")}</button>
              <button type="button" className="room-status-action" disabled={pendingRoomId === room.id} aria-busy={pendingRoomId === room.id}
                onClick={() => onStatus(room)}>{pendingRoomId === room.id ? t("actions.working") : room.status === "active" ? t("actions.archive") : t("actions.reactivate")}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
