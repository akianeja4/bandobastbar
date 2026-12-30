import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  window.dispatchEvent(new Event("afterprint"));
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("Receipt printing", () => {
  it("refuses blank receipts without opening the print window", async () => {
    const { browserPrintReceipt } = await import("../lib/hardware");
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    expect(() => browserPrintReceipt(" ", "80")).toThrow("Select a bill");
    expect(print).not.toHaveBeenCalled();
  });

  it("prepares the receipt before printing and keeps paper setup until afterprint", async () => {
    const { browserPrintReceipt } = await import("../lib/hardware");
    document.body.innerHTML = '<div id="receipt"></div>';
    vi.spyOn(window, "print").mockImplementation(() => {
      expect(document.getElementById("receipt")?.textContent).toBe("Test receipt\nTOTAL Rs.100");
      expect(document.documentElement.style.getPropertyValue("--receipt-width")).toBe("58mm");
    });
    browserPrintReceipt("Test receipt\nTOTAL Rs.100", "58");
    expect(document.head.querySelector("style")?.textContent).toContain("54mm");
    window.dispatchEvent(new Event("afterprint"));
    expect(document.head.querySelector("style")).toBeNull();
  });

  it("reports incomplete USB transfers rather than claiming success", async () => {
    const device = {
      configuration: {
        interfaces: [
          {
            interfaceNumber: 0,
            alternates: [{ endpoints: [{ direction: "out", endpointNumber: 1 }] }],
          },
        ],
      },
      open: vi.fn(),
      claimInterface: vi.fn(),
      transferOut: vi.fn().mockResolvedValue({ status: "stall", bytesWritten: 0 }),
    };
    Object.defineProperty(navigator, "usb", {
      configurable: true,
      value: { requestDevice: async () => device },
    });
    const { connectUSB, rawPrint } = await import("../lib/hardware");
    await connectUSB();
    await expect(rawPrint("Receipt")).rejects.toThrow("did not accept");
  });

  it("serializes consecutive receipts and drawer pulses on the same serial writer", async () => {
    const writes: number[] = [];
    let locked = false;
    const writable = {
      getWriter: () => {
        if (locked) throw Error("Port is locked");
        locked = true;
        return {
          write: async (bytes: Uint8Array) => {
            await Promise.resolve();
            writes.push(bytes[0]!);
          },
          releaseLock: () => {
            locked = false;
          },
        };
      },
    };
    Object.defineProperty(navigator, "serial", {
      configurable: true,
      value: { requestPort: async () => ({ open: async () => {}, writable }) },
    });
    const { connectSerial, sendRaw } = await import("../lib/hardware");
    await connectSerial();
    await Promise.all([sendRaw(new Uint8Array([1])), sendRaw(new Uint8Array([2]))]);
    expect(writes).toEqual([1, 2]);
  });
});
