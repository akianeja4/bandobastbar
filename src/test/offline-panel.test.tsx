import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
const store = vi.hoisted(() => ({ entries: vi.fn() }));
vi.mock("../lib/offline-store", () => ({
  entries: store.entries,
  put: vi.fn(), publicKey: vi.fn(), prepareCache: vi.fn(),
}));
import { OfflinePanel } from "../components/pos/offline-panel";
const props = {
  onClose: vi.fn(), onPrepare: vi.fn(), onReview: vi.fn(), onReload: vi.fn(), online: true,
};
beforeEach(() => { store.entries.mockReset(); store.entries.mockResolvedValue([]); });
describe("Local activity access", () => {
  it("does not read local staff events for non-Admins", () => {
    render(<OfflinePanel {...props} admin={false} />);
    expect(store.entries).not.toHaveBeenCalled();
    expect(screen.queryByText("Local action log")).not.toBeInTheDocument();
  });
  it("loads activity for an Admin and clears access when the role changes", async () => {
    const { rerender } = render(<OfflinePanel {...props} admin />);
    await waitFor(() => expect(store.entries).toHaveBeenCalledTimes(1));
    rerender(<OfflinePanel {...props} admin={false} />);
    expect(screen.queryByText("Local action log")).not.toBeInTheDocument();
    expect(store.entries).toHaveBeenCalledTimes(1);
  });
  it("discards an in-flight log read when Admin access is removed", async () => {
    let resolve!: (rows: unknown[]) => void;
    store.entries.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { rerender } = render(<OfflinePanel {...props} admin />);
    rerender(<OfflinePanel {...props} admin={false} />);
    resolve([{ event_id: "private-event", user_email: "private@example.test", sync_status: "queued" }]);
    await waitFor(() => expect(screen.queryByText(/private@example/)).not.toBeInTheDocument());
    expect(screen.queryByText("Export Local Log CSV")).not.toBeInTheDocument();
  });
});