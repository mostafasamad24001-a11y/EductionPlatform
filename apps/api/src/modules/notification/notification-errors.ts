import { NotFoundError } from "../../lib/errors/app-errors.js";

/**
 * Notification not found for this recipient's membership,
 * or cross-tenant/cross-recipient access attempted.
 */
export class NotificationNotFoundError extends NotFoundError {
  constructor(notificationId?: string) {
    const message = notificationId
      ? `Notification not found: ${notificationId}`
      : "Notification not found";
    super(message, "NOTIFICATION_NOT_FOUND");
    this.name = "NotificationNotFoundError";
  }
}
