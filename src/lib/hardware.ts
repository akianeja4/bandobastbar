type Port = {
  open: (o: { baudRate: number }) => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
};
type USBDevice = {
  opened: boolean;
  configuration: {
    interfaces: {
      interfaceNumber: number;
      alternates: { endpoints: { direction: string; endpointNumber: number }[] }[];
    }[];
  } | null;
  open: () => Promise<void>;
  selectConfiguration: (n: number) => Promise<void>;
  claimInterface: (n: number) => Promise<void>;
  transferOut: (n: number, b: Uint8Array) => Promise<{ status: string; bytesWritten: number }>;
};
let port: Port | null = null;
let usb: USBDevice | null = null;
let endpoint = 1;
export async function connectSerial() {
  const nav = navigator as Navigator & { serial?: { requestPort: () => Promise<Port> } };
  if (!nav.serial)
    throw Error("Web Serial is unavailable. Use desktop Chrome or Edge, or browser printing.");
  const selected = await nav.serial.requestPort();
  await selected.open({ baudRate: 9600 });
  if (!selected.writable) throw Error("Printer has no writable serial connection.");
  port = selected;
  usb = null;
}
export async function connectUSB() {
  const nav = navigator as Navigator & {
    usb?: { requestDevice: (o: { filters: unknown[] }) => Promise<USBDevice> };
  };
  if (!nav.usb) throw Error("WebUSB is unavailable. Use desktop Chrome or Edge.");
  const selected = await nav.usb.requestDevice({ filters: [] });
  await selected.open();
  if (!selected.configuration) await selected.selectConfiguration(1);
  const iface = selected.configuration?.interfaces.find((i) =>
    i.alternates.some((a) => a.endpoints.some((e) => e.direction === "out")),
  );
  if (!iface) throw Error("Printer has no accessible USB output interface.");
  await selected.claimInterface(iface.interfaceNumber);
  endpoint =
    iface.alternates.flatMap((a) => a.endpoints).find((e) => e.direction === "out")
      ?.endpointNumber ?? 1;
  usb = selected;
  port = null;
}
let sending: Promise<void> | null = null;
export function sendRaw(bytes: Uint8Array): Promise<void> {
  const next = (sending ?? Promise.resolve()).then(() => writeRaw(bytes));
  sending = next.catch(() => {});
  return next;
}
async function writeRaw(bytes: Uint8Array) {
  if (port?.writable) {
    const writer = port.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  } else if (usb) {
    const result = await usb.transferOut(endpoint, bytes);
    if (result.status !== "ok" || result.bytesWritten !== bytes.length)
      throw Error(
        "The printer did not accept the complete receipt. Reconnect it or use browser printing.",
      );
  } else throw Error("Connect a printer first. Browser print cannot send drawer pulses.");
}
export const openDrawer = (pin: number) => sendRaw(new Uint8Array([27, 112, pin, 25, 250]));
export async function rawPrint(text: string) {
  await sendRaw(
    new Uint8Array([
      27,
      64,
      ...new TextEncoder().encode(text.replaceAll("₹", "Rs.")),
      ...[10, 10, 10, 29, 86, 0],
    ]),
  );
}

let clearPrintStyles: (() => void) | null = null;
export function browserPrintReceipt(text: string, width: string) {
  if (!text.trim()) throw Error("Select a bill or a printer test before printing.");
  const receipt = document.getElementById("receipt");
  if (!receipt) throw Error("Receipt preview is unavailable. Refresh the app and try again.");
  clearPrintStyles?.();
  receipt.textContent = text;
  const paperWidth = width === "58" ? "58" : "80";
  document.documentElement.style.setProperty("--receipt-width", paperWidth + "mm");
  const style = document.createElement("style");
  style.textContent = `@media print { @page { size: auto; margin: 2mm; } .receipt { width: ${Number(paperWidth) - 4}mm !important; } }`;
  document.head.append(style);
  const cleanup = () => {
    style.remove();
    window.removeEventListener("afterprint", cleanup);
    clearPrintStyles = null;
  };
  clearPrintStyles = cleanup;
  window.addEventListener("afterprint", cleanup);
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
