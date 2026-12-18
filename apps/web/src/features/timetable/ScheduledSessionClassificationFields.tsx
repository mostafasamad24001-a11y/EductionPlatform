import type { RoomSummary, SessionTypeSummary } from "@education-template/shared";
import { RoomSelector } from "./RoomSelector";
import { SessionTypeSelector } from "./SessionTypeSelector";

export function ScheduledSessionClassificationFields({ room, sessionType, onRoomChange, onSessionTypeChange, disabled }: {
  room: RoomSummary | null;
  sessionType: SessionTypeSummary | null;
  onRoomChange: (value: RoomSummary | null) => void;
  onSessionTypeChange: (value: SessionTypeSummary | null) => void;
  disabled?: boolean;
}) {
  return <div className="space-y-4"><RoomSelector value={room} onChange={onRoomChange} disabled={disabled} /><SessionTypeSelector value={sessionType} onChange={onSessionTypeChange} disabled={disabled} /></div>;
}
