import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationListPage } from "./NotificationListPage";
import { useNotifications, useUnreadCount } from "./use-notifications";
import { useMarkNotificationRead, useMarkAllNotificationsRead } from "./use-notification-mutations";

// Mock hooks
vi.mock("./use-notifications", () => ({
  useNotifications: vi.fn(),
  useUnreadCount: vi.fn(),
}));

vi.mock("./use-notification-mutations", () => ({
  useMarkNotificationRead: vi.fn(),
  useMarkAllNotificationsRead: vi.fn(),
}));

vi.mock("./notification-gate", () => ({
  useNotificationGate: () => ({
    applicationUserId: "user-1",
    institutionMembershipId: "mem-1",
    institutionId: "inst-1",
    canRead: true,
    scopeReady: true,
  }),
  assertNotificationWriteReady: vi.fn(),
}));

const mockUseNotifications = vi.mocked(useNotifications);
const mockUseUnreadCount = vi.mocked(useUnreadCount);
const mockUseMarkNotificationRead = vi.mocked(useMarkNotificationRead);
const mockUseMarkAllNotificationsRead = vi.mocked(useMarkAllNotificationsRead);

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={["/notifications"]}>
      <QueryClientProvider client={queryClient}>
        <NotificationListPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseMarkNotificationRead.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
  } as unknown as unknown as ReturnType<typeof useMarkNotificationRead>);
  mockUseMarkAllNotificationsRead.mockReturnValue({
    mutate: vi.fn(),
    isPending: false,
  } as unknown as unknown as ReturnType<typeof useMarkAllNotificationsRead>);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("NotificationListPage", () => {
  it("1. shows loading state", () => {
    mockUseNotifications.mockReturnValue({ data: undefined, isLoading: true, isError: false } as unknown as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: undefined } as unknown as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("Loading notifications...")).toBeInTheDocument();
  });

  it("2. shows error state", () => {
    mockUseNotifications.mockReturnValue({ data: undefined, isLoading: false, isError: true } as unknown as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: undefined } as unknown as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Notifications could not be loaded.");
  });

  it("3. shows empty state", () => {
    mockUseNotifications.mockReturnValue({
      data: { notifications: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 0 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("New assignments, assessments, grades, and published content will appear here.")).toBeInTheDocument();
  });

  it("4. renders notification cards", () => {
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "New assignment", body: "A new assignment", targetPath: "/assignments/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("New assignment")).toBeInTheDocument();
    expect(screen.getByText("A new assignment")).toBeInTheDocument();
  });

  it("keeps the mobile notification toolbar in normal flow before the first message", () => {
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "First notification", body: "Body", targetPath: "/assignments/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    const inbox = screen.getByRole("region", { name: "Notifications" });
    const toolbar = inbox.querySelector(".notification-toolbar");
    const row = inbox.querySelector(".notification-row");
    expect(toolbar).not.toBeNull();
    expect(row).not.toBeNull();
    expect(toolbar).not.toHaveAttribute("style");
    expect(toolbar!.compareDocumentPosition(row!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("5. shows unread count badge", () => {
    mockUseNotifications.mockReturnValue({
      data: { notifications: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 3 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText(/Unread \(3\)/)).toBeInTheDocument();
  });

  it("6. shows mark all read button when unread count > 0", () => {
    mockUseNotifications.mockReturnValue({
      data: { notifications: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 2 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("Mark all read")).toBeInTheDocument();
  });

  it("7. hides mark all read button when unread count is 0", () => {
    mockUseNotifications.mockReturnValue({
      data: { notifications: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 0 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.queryByText("Mark all read")).not.toBeInTheDocument();
  });

  it("does not present an unavailable unread count as zero and offers a retry", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockUseNotifications.mockReturnValue({
      data: { notifications: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("Unread count unavailable")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("8. shows mark read button for unread notifications", () => {
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "Test", body: "Body", targetPath: "/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("Mark read")).toBeInTheDocument();
  });

  it("9. hides mark read button for already-read notifications", () => {
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "Test", body: "Body", targetPath: "/1", createdAt: "2026-09-12T00:00:00Z", readAt: "2026-09-12T01:00:00Z" },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 0 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.queryByText("Mark read")).not.toBeInTheDocument();
  });

  it("10. switches between All and Unread tabs", async () => {
    const user = userEvent.setup();
    mockUseNotifications.mockReturnValue({
      data: { notifications: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 0 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    const unreadTab = screen.getByText(/Unread/);
    await user.click(unreadTab);
    expect(mockUseNotifications).toHaveBeenCalledWith(expect.objectContaining({ unreadOnly: true }));
  });

  it("11. marks notification as read on button click", async () => {
    const user = userEvent.setup();
    const mockMutate = vi.fn();
    mockUseMarkNotificationRead.mockReturnValue({ mutate: mockMutate, isPending: false } as unknown as ReturnType<typeof useMarkNotificationRead>);
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "Test", body: "Body", targetPath: "/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    await user.click(screen.getByText("Mark read"));
    expect(mockMutate).toHaveBeenCalledWith("n1");
  });

  it("12. marks all as read on button click", async () => {
    const user = userEvent.setup();
    const mockMutate = vi.fn();
    mockUseMarkAllNotificationsRead.mockReturnValue({ mutate: mockMutate, isPending: false } as unknown as ReturnType<typeof useMarkAllNotificationsRead>);
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "Test", body: "Body", targetPath: "/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    await user.click(screen.getByText("Mark all read"));
    expect(mockMutate).toHaveBeenCalled();
  });

  it("13. renders both unread and read notifications with distinct styling", () => {
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "Unread item", body: "Body", targetPath: "/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
          { id: "n2", eventType: "assessment_published", title: "Read item", body: "Body", targetPath: "/2", createdAt: "2026-09-12T00:00:00Z", readAt: "2026-09-12T01:00:00Z" },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    renderPage();
    expect(screen.getByText("Unread item")).toBeInTheDocument();
    expect(screen.getByText("Read item")).toBeInTheDocument();
    expect(screen.getByText("Mark read")).toBeInTheDocument();
  });

  it("shows a localized error when a read mutation fails", () => {
    mockUseNotifications.mockReturnValue({
      data: {
        notifications: [
          { id: "n1", eventType: "assignment_published", title: "Unread item", body: "Body", targetPath: "/1", createdAt: "2026-09-12T00:00:00Z", readAt: null },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useNotifications>);
    mockUseUnreadCount.mockReturnValue({ data: { count: 1 } } as unknown as ReturnType<typeof useUnreadCount>);
    mockUseMarkNotificationRead.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      isError: true,
    } as unknown as ReturnType<typeof useMarkNotificationRead>);
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This notification could not be marked as read. Try again.",
    );
  });
});
