import asyncio

async def receiveInput(reader):
    while True:
        data = await reader.read(256) # Read up to 256 bytes
        if not data:
            print("\nDisconnected by server")
            break
        print(f"\n[Server] {data.decode()!r}")

async def run():
    # Connect to the server
    host = '127.0.0.1'          #localhost
    port = 11112
    reader, writer = await asyncio.open_connection(host, port)

    # Send data
    print(f"Sending: Webapp Connected")
    writer.write("Webapp Connected".encode())
    await writer.drain() # Ensure data is sent

    # Receive response
    data = await reader.read(256) # Read up to 256 bytes
    print(f"Received: {data.decode()!r}")


    data = await reader.read(1024)
    print("BT devices printed:")
    print(data.decode())

    writer.write(input().encode())
    await writer.drain()

    data = await reader.read(256)
    print(f"Received: {data.decode()!r}")

    recvInput = asyncio.create_task(receiveInput(reader))
    loop = asyncio.get_event_loop()

    while True:
        line = await loop.run_in_executor(None, input)
        writer.write(line.encode())
        await writer.drain()
        if line.lower() == 'quit':
            writer.close()
            print("Closed socket")
            break


if __name__ == "__main__":
    asyncio.run(run())