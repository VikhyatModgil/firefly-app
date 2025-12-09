const noble = require('@abandonware/noble');

class BluetoothService {
  constructor() {
    this.discoveredDevices = new Map();
    this.isScanning = false;
    this.scanTimeout = null;
    this.SCAN_DURATION = 10000; // Scan for 10 seconds

    this.initializeNoble();
  }

  initializeNoble() {
    console.log('Initializing Bluetooth service...');

    noble.on('stateChange', (state) => {
      console.log(`Bluetooth adapter state changed to: ${state}`);

      if (state === 'poweredOn') {
        console.log('Bluetooth is ready to scan');
      } else {
        console.log('Bluetooth is not available:', state);
        if (this.isScanning) {
          this.stopScanning();
        }
      }
    });

    noble.on('discover', (peripheral) => {
      const device = {
        id: peripheral.id,
        address: peripheral.address,
        addressType: peripheral.addressType,
        name: peripheral.advertisement?.localName || 'Unknown Device',
        rssi: peripheral.rssi,
        txPowerLevel: peripheral.advertisement?.txPowerLevel,
        serviceUuids: peripheral.advertisement?.serviceUuids || [],
        manufacturerData: peripheral.advertisement?.manufacturerData?.toString('hex') || null,
        serviceData: peripheral.advertisement?.serviceData || [],
        lastSeen: new Date().toISOString()
      };

      this.discoveredDevices.set(peripheral.id, device);
      console.log(`Discovered BLE device: ${device.name} (${device.id}) RSSI: ${device.rssi}`);
    });

    noble.on('scanStart', () => {
      console.log('BLE scan started');
      this.isScanning = true;
    });

    noble.on('scanStop', () => {
      console.log('BLE scan stopped');
      this.isScanning = false;
    });
  }

  async startScanning(duration = this.SCAN_DURATION) {
    return new Promise((resolve, reject) => {
      // Clear previous timeout if any
      if (this.scanTimeout) {
        clearTimeout(this.scanTimeout);
      }

      // Clear old devices
      this.discoveredDevices.clear();

      // Check if Bluetooth is ready
      if (noble.state !== 'poweredOn') {
        console.log('Bluetooth is not ready. Current state:', noble.state);
        return reject(new Error(`Bluetooth is not ready. State: ${noble.state}`));
      }

      // Start scanning for all BLE devices
      console.log(`Starting BLE scan for ${duration}ms...`);
      noble.startScanning([], true); // Allow duplicates to update RSSI

      // Stop scanning after duration
      this.scanTimeout = setTimeout(() => {
        this.stopScanning();
        resolve(this.getDevices());
      }, duration);
    });
  }

  stopScanning() {
    if (this.isScanning) {
      console.log('Stopping BLE scan...');
      noble.stopScanning();
    }
    if (this.scanTimeout) {
      clearTimeout(this.scanTimeout);
      this.scanTimeout = null;
    }
  }

  getDevices() {
    const devices = Array.from(this.discoveredDevices.values());

    // Sort by RSSI (signal strength) - higher is better
    devices.sort((a, b) => b.rssi - a.rssi);

    console.log(`Returning ${devices.length} discovered devices`);
    return devices;
  }

  getDeviceById(id) {
    return this.discoveredDevices.get(id);
  }

  isBluetoothReady() {
    return noble.state === 'poweredOn';
  }

  getBluetoothState() {
    return noble.state;
  }
}

// Singleton instance
const bluetoothService = new BluetoothService();

module.exports = bluetoothService;
