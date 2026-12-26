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
  transferOut: (n: number, b: Uint8Array) => Promise<unknown>;
};
let port: Port | null = null;
let usb: USBDevice | null = null;
let endpoint = 1;
export async function connectSerial() {
  const nav = navigator as Navigator & { serial?: { requestPort: () => Promise<Port> } };
  if (!nav.serial)
    throw Error("Web Serial is unavailable. Use desktop Chrome or Edge, or browser printing.");
  port = await nav.serial.requestPort();
  await port.open({ baudRate: 9600 });
}
export async function connectUSB() {
  const nav = navigator as Navigator & {
    usb?: { requestDevice: (o: { filters: unknown[] }) => Promise<USBDevice> };
  };
  if (!nav.usb) throw Error("WebUSB is unavailable. Use desktop Chrome or Edge.");
  usb = await nav.usb.requestDevice({ filters: [] });
  await usb.open();
  if (!usb.configuration) await usb.selectConfiguration(1);
  const iface = usb.configuration?.interfaces.find((i) =>
    i.alternates.some((a) => a.endpoints.some((e) => e.direction === "out")),
  );
  if (!iface) throw Error("Printer has no accessible USB output interface.");
  await usb.claimInterface(iface.interfaceNumber);
  endpoint =
    iface.alternates.flatMap((a) => a.endpoints).find((e) => e.direction === "out")
      ?.endpointNumber ?? 1;
}
export async function sendRaw(bytes: Uint8Array) {
  if (port?.writable) {
    const writer = port.writable.getWriter();
    try {
      await writer.write(bytes);
    } finally {
      writer.releaseLock();
    }
  } else if (usb) await usb.transferOut(endpoint, bytes);
  else throw Error("Connect a printer first. Browser print cannot send drawer pulses.");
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
