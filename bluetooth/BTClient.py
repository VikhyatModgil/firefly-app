import asyncio
import sys
from bleak import BleakScanner, BleakClient

SERVICE_UUID = "12345678-1234-5678-1234-56789abcdef0"
RX_UUID      = "12345678-1234-5678-1234-56789abcdef1"
TX_UUID      = "12345678-1234-5678-1234-56789abcdef2"


async def pick_device(reader, writer):
    print("Scanning for BLE devices...")
    devices = await BleakScanner.discover(timeout=5.0)

    if not devices:
        print("No BLE devices found. Make sure the server is advertising.")
        return None

    devicelist = ''
    for i, d in enumerate(devices):
        devicelist += f"[{i}] {d.name or '<no name>'}   [{d.address}]\n"
        #print(f"[{i}] {d.name or '<no name>'}   [{d.address}]\n")
        #print("hi")
        #print(devicelist)

    print("Scan complete")
    writer.write(devicelist.encode())
    await writer.drain()

    data = await reader.read(256)
    idx = int(data.decode())
    return devices[idx]

async def handle_client(reader, writer):
    data = await reader.read(256)  # Read up to 256 bytes
    message = data.decode()
    if message != "Webapp Connected":
        print("Did not connect to webapp")
        exit(1)

    writer.write("Bluetooth Server Connected".encode())
    await writer.drain()

    def handle_notification(sender, data: bytearray):
        text = data.decode("utf-8", errors="replace")
        writer.write(text.encode())

    reconnect = True
    while(reconnect):
        dev = await pick_device(reader, writer)
        if dev is None:
            return

        print(f"Connecting to {dev.address}...")
        async with BleakClient(dev) as client:
            writer.write("Connected!".encode())

            # Subscribe to TX notifications
            await client.start_notify(TX_UUID, handle_notification)
            print("Subscribed to TX notifications.")

            while True:
                data = await reader.read(256)
                line = data.decode()
                if line.lower() == "quit":
                    reconnect = False
                    break
                elif line.lower() == "reconnect":
                    reconnect = True
                    break

                await client.write_gatt_char(RX_UUID, line.encode("utf-8"), response=True)
                print("> ", end="", flush=True)

            await client.stop_notify(TX_UUID)
            print("Disconnected.")
    writer.close()
    server.close()
    print("Socket Closed")

async def run():
    global server
    host = '127.0.0.1'          #localhost
    port = 11112
    server = await asyncio.start_server(handle_client, host, port)

    print("Waiting for socket connection")
    async with server:
        await server.serve_forever()

if __name__ == "__main__":
    try:
        asyncio.run(run())
    except asyncio.CancelledError:
        print("Program ended")