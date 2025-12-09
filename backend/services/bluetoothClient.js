const noble = require('@abandonware/noble');

const SERVICE_UUID = '1234567812345678123456789abcdef0';
const RX_UUID = '1234567812345678123456789abcdef1';
const TX_UUID = '1234567812345678123456789abcdef2';

class BluetoothClient {
  constructor() {
    this.peripheral = null;
    this.rxCharacteristic = null;
    this.txCharacteristic = null;
    this.isConnected = false;
    this.messageCallback = null;
  }

  async connect(deviceId) {
    return new Promise((resolve, reject) => {
      try {
        console.log(`[BT Client] Connecting to device: ${deviceId}`);

        const discoveredDevices = [];
        let scanTimeout;

        const onDiscover = (peripheral) => {
          if (peripheral.id === deviceId) {
            console.log(`[BT Client] Found device: ${peripheral.advertisement.localName || peripheral.id}`);
            noble.removeListener('discover', onDiscover);
            noble.stopScanning();
            clearTimeout(scanTimeout);
            this.connectToPeripheral(peripheral, resolve, reject);
          }
        };

        noble.on('discover', onDiscover);

        if (noble.state === 'poweredOn') {
          noble.startScanning([SERVICE_UUID], false);
        } else {
          noble.once('stateChange', (state) => {
            if (state === 'poweredOn') {
              noble.startScanning([SERVICE_UUID], false);
            } else {
              reject(new Error(`Bluetooth not ready: ${state}`));
            }
          });
        }

        scanTimeout = setTimeout(() => {
          noble.removeListener('discover', onDiscover);
          noble.stopScanning();
          reject(new Error('Device not found within timeout'));
        }, 10000);

      } catch (error) {
        reject(error);
      }
    });
  }

  async connectToPeripheral(peripheral, resolve, reject) {
    try {
      this.peripheral = peripheral;

      this.peripheral.connect((error) => {
        if (error) {
          return reject(error);
        }

        console.log(`[BT Client] Connected to ${this.peripheral.advertisement.localName || this.peripheral.id}`);

        this.peripheral.discoverSomeServicesAndCharacteristics(
          [SERVICE_UUID],
          [RX_UUID, TX_UUID],
          (error, services, characteristics) => {
            if (error) {
              console.error('[BT Client] Discover failed:', error);
              this.peripheral.disconnect();
              return reject(error);
            }

            // Normalize UUIDs for comparison (remove hyphens and convert to lowercase)
            const normalizeUuid = (uuid) => uuid.replace(/-/g, '').toLowerCase();
            const rxUuidNorm = normalizeUuid(RX_UUID);
            const txUuidNorm = normalizeUuid(TX_UUID);

            this.rxCharacteristic = characteristics.find(c => normalizeUuid(c.uuid) === rxUuidNorm);
            this.txCharacteristic = characteristics.find(c => normalizeUuid(c.uuid) === txUuidNorm);

            console.log('[BT Client] Found characteristics:', {
              rx: this.rxCharacteristic ? this.rxCharacteristic.uuid : 'NOT FOUND',
              tx: this.txCharacteristic ? this.txCharacteristic.uuid : 'NOT FOUND'
            });

            if (!this.rxCharacteristic || !this.txCharacteristic) {
              this.peripheral.disconnect();
              return reject(new Error('Required characteristics not found'));
            }

            // Set up the data event listener BEFORE subscribing
            this.txCharacteristic.on('data', (data) => {
              const message = data.toString('utf-8');
              console.log(`[BT Client] Received notification: ${message}`);
              if (this.messageCallback) {
                this.messageCallback(message);
              }
            });

            console.log('[BT Client] Subscribing to TX notifications...');
            this.txCharacteristic.subscribe((error) => {
              if (error) {
                console.error('[BT Client] Subscription failed:', error);
                this.peripheral.disconnect();
                return reject(error);
              }

              console.log('[BT Client] Successfully subscribed to TX notifications');

              this.peripheral.once('disconnect', () => {
                console.log('[BT Client] Disconnected');
                this.isConnected = false;
                this.peripheral = null;
              });

              this.isConnected = true;
              resolve();
            });
          }
        );
      });
    } catch (error) {
      console.error('[BT Client] Connection failed:', error.message);
      reject(error);
    }
  }

  async sendMessage(message) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected || !this.rxCharacteristic) {
        return reject(new Error('Not connected to device'));
      }

      const buffer = Buffer.from(message, 'utf-8');
      console.log(`[BT Client] Sending: ${message} (${buffer.length} bytes)`);

      // false = withoutResponse parameter (we want response for reliability)
      this.rxCharacteristic.write(buffer, false, (error) => {
        if (error) {
          console.error('[BT Client] Write failed:', error);
          return reject(error);
        }
        console.log(`[BT Client] Write acknowledged: ${message}`);
        resolve();
      });
    });
  }

  async disconnect() {
    return new Promise((resolve) => {
      if (this.peripheral && this.isConnected) {
        this.peripheral.disconnect(() => {
          this.isConnected = false;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  onMessage(callback) {
    this.messageCallback = callback;
  }
}

module.exports = BluetoothClient;
