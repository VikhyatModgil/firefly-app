using System;
using System.Net;
using System.Net.Sockets;
using System.Collections.Concurrent;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Storage.Streams;
using Windows.Devices.Printers;

namespace WinBleGattTwoWay
{
    internal class Program
    {
        // Service & characteristic UUIDs
        private static readonly Guid ServiceUuid =
            Guid.Parse("12345678-1234-5678-1234-56789abcdef0");

        // Client -> Server (RX) : Write-only
        private static readonly Guid RxCharUuid =
            Guid.Parse("12345678-1234-5678-1234-56789abcdef1");

        // Server -> Client (TX) : Notify (and readable for debugging)
        private static readonly Guid TxCharUuid =
            Guid.Parse("12345678-1234-5678-1234-56789abcdef2");

        private static GattLocalCharacteristic _rxChar;
        private static GattLocalCharacteristic _txChar;

        private static readonly ConcurrentQueue<string> _messageQueue = new();
        private static readonly SemaphoreSlim _messageSignal = new(0);

        private static Socket clientSocket;

        static async Task Main(string[] args)
        {
            Console.WriteLine("Starting BLE GATT two-way server...");

            // 1. Create the GATT service
            var serviceResult = await GattServiceProvider.CreateAsync(ServiceUuid);
            if (serviceResult.Error != BluetoothError.Success)
            {
                Console.WriteLine($"Failed to create GATT service: {serviceResult.Error}");
                return;
            }

            var serviceProvider = serviceResult.ServiceProvider;

            // 2. Create RX characteristic (client -> server)
            var rxParams = new GattLocalCharacteristicParameters
            {
                CharacteristicProperties =
                    GattCharacteristicProperties.Write,
                WriteProtectionLevel = GattProtectionLevel.Plain,
                UserDescription = "RX: client -> server"
            };

            var rxResult = await serviceProvider.Service.CreateCharacteristicAsync(
                RxCharUuid, rxParams);

            if (rxResult.Error != BluetoothError.Success)
            {
                Console.WriteLine($"Failed to create RX characteristic: {rxResult.Error}");
                return;
            }

            _rxChar = rxResult.Characteristic;

            // 3. Create TX characteristic (server -> client)
            var txParams = new GattLocalCharacteristicParameters
            {
                CharacteristicProperties =
                    GattCharacteristicProperties.Read |
                    GattCharacteristicProperties.Notify,
                ReadProtectionLevel = GattProtectionLevel.Plain,
                UserDescription = "TX: server -> client"
            };

            var txResult = await serviceProvider.Service.CreateCharacteristicAsync(
                TxCharUuid, txParams);

            if (txResult.Error != BluetoothError.Success)
            {
                Console.WriteLine($"Failed to create TX characteristic: {txResult.Error}");
                return;
            }

            _txChar = txResult.Characteristic;

            // 4. Hook RX write + TX read events
            _rxChar.WriteRequested += RxChar_WriteRequested;
            _txChar.ReadRequested += TxChar_ReadRequested;

            // 5. Start GATT advertising
            var advParameters = new GattServiceProviderAdvertisingParameters
            {
                IsConnectable = true,
                IsDiscoverable = true
            };
            serviceProvider.StartAdvertising(advParameters);

            Console.WriteLine("Advertising as 'WinChatBLE'");
            Console.WriteLine($"Service UUID: {ServiceUuid}");
            Console.WriteLine($"RX Characteristic UUID: {RxCharUuid}");
            Console.WriteLine($"TX Characteristic UUID: {TxCharUuid}");
            Console.WriteLine();
            Console.WriteLine("Connect with a BLE client, subscribe to TX notifications,");
            Console.WriteLine("and write UTF-8 text to RX. We'll echo it back.");
            Console.WriteLine();
            Console.WriteLine("Type in the console to send messages to the client.");
            Console.WriteLine("Type 'quit' to stop.");
            Console.Write("> ");

            Task.Run(BroadcastLoop);

            // Socket Creation
            //create endpoint for socket
            int port = 11111;
            IPAddress ipAddr = IPAddress.Parse("127.0.0.1");            //localhost
            IPEndPoint localEndPoint = new IPEndPoint(ipAddr, port);

            Socket listener = new Socket(ipAddr.AddressFamily, SocketType.Stream, ProtocolType.Tcp);
            
            try
            {
                listener.Bind(localEndPoint);
                listener.Listen(10);         //only allow one connection(firefly webapp)

                Console.WriteLine("Waiting connection ... ");
                clientSocket = listener.Accept();
                Console.WriteLine("Connection Established");

                // Data buffer
                byte[] bytes = new Byte[1024];
                string data = null;

                //Get response from client
                int numByte = clientSocket.Receive(bytes);
                data += Encoding.ASCII.GetString(bytes, 0, numByte);

                //Ensure correct connection
                if(!data.Equals("Webapp Connected"))
                {
                    Console.WriteLine("Expected Webapp Connected");
                    return;
                }

                //Send success message
                clientSocket.Send(Encoding.ASCII.GetBytes("Bluetooth Server Connected"));
            }
            catch (Exception ex)
            {
                Console.WriteLine(ex.ToString());
                return;
            }

            // 6. Console loop to send messages to client (server -> client)
            try
            {
                while (true)
                {
                    byte[] bytes = new Byte[1024];
                    string data = null;

                    //Get response from client
                    int numByte = clientSocket.Receive(bytes);
                    data += Encoding.ASCII.GetString(bytes, 0, numByte);

                    var line = data;
                    if (line == null) continue;
                    if (line.Equals("quit", StringComparison.OrdinalIgnoreCase))
                        break;

                    EnqueueMessage($"Server: {line}");
                    Console.Write("> ");
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine(ex.ToString());
            }
            finally
            {
                serviceProvider.StopAdvertising();
                Console.WriteLine("Stopped.");
            }

        }

        /// <summary>
        /// Handles client writes to RX (client -> server).
        /// </summary>
        private static async void RxChar_WriteRequested(
            GattLocalCharacteristic sender,
            GattWriteRequestedEventArgs args)
        {
            var deferral = args.GetDeferral();
            try
            {
                var request = await args.GetRequestAsync();
                if (request == null)
                    return;

                var reader = DataReader.FromBuffer(request.Value);
                var bytes = new byte[request.Value.Length];
                reader.ReadBytes(bytes);
                var text = Encoding.UTF8.GetString(bytes);

                Console.WriteLine($"Client -> PC: {text}");

                // Acknowledge the write
                request.Respond();

                // Echo back to client via TX notifications
                EnqueueMessage($"Echo: {text}");
            }
            finally
            {
                deferral.Complete();
            }
        }

        /// <summary>
        /// Handles client reads of TX (optional, just returns last message).
        /// </summary>
        private static async void TxChar_ReadRequested(
            GattLocalCharacteristic sender,
            GattReadRequestedEventArgs args)
        {
            var deferral = args.GetDeferral();
            try
            {
                var request = await args.GetRequestAsync();
                if (request == null)
                    return;

                var msg = "TX read: subscribe to notifications for live messages.";
                var writer = new DataWriter();
                writer.WriteString(msg);

                request.RespondWithValue(writer.DetachBuffer());
            }
            finally
            {
                deferral.Complete();
            }
        }

        private static void EnqueueMessage(string msg)
        {
            _messageQueue.Enqueue(msg);
            _messageSignal.Release();
        }

        /// <summary>
        /// Sends a text message to all subscribed TX clients via notifications.
        /// </summary>
        private static async Task BroadcastLoop()
        {
            while (true)
            {
                await _messageSignal.WaitAsync(); // wait for at least one message

                while (_messageQueue.TryDequeue(out var msg))
                {
                    if (_txChar == null)
                        continue;

                    Console.WriteLine($"Broadcasting: {msg}");

                    var writer = new DataWriter();
                    writer.WriteString(msg);
                    var buffer = writer.DetachBuffer();

                    try
                    {
                        var results = await _txChar.NotifyValueAsync(buffer);
                        foreach (var result in results)
                        {
                            Console.WriteLine(
                                $"  Notified client, status={result.Status}, error={result.ProtocolError}");
                        }
                        DataReader dataReader = DataReader.FromBuffer(buffer);
                        dataReader.UnicodeEncoding = Windows.Storage.Streams.UnicodeEncoding.Utf8;
                        clientSocket.Send(Encoding.ASCII.GetBytes(dataReader.ReadString(buffer.Length)));
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"Notify failed: {ex.Message}");
                    }
                }
            }
        }

    }
}
