const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const BluetoothClient = require('../services/bluetoothClient');

class BluetoothProtocol {
  constructor() {
    this.selectedDevice = null;
    this.serverProcess = null;
    this.socketClient = null;
    this.isConnected = false;
    this.messageRouter = null;
    this.messageBuffer = '';
    this.bleClient = new BluetoothClient();
  }

  setMessageRouter(messageRouter) {
    this.messageRouter = messageRouter;
  }

  async start() {
    try {
        if (process.platform !== 'win32') {
          console.log(`[BT] Skipping - not supported on ${process.platform}`);
          return;
        }

        console.log('[BT] Starting Bluetooth server...');
        const bluetoothDir = path.join(__dirname, '../../bluetooth');
        const exePath = path.join(bluetoothDir, 'BLEServer.exe');

        this.serverProcess = spawn(exePath, [], {
            cwd: bluetoothDir,
            shell: false,
            windowsHide: true
        });

      this.serverProcess.on('error', (error) => {
        console.error(`[BT] Failed to start: ${error.message}`);
        this.isConnected = false;
        this.serverProcess = null;
      });

      this.serverProcess.stdout.on('data', (data) => {
        console.log(`[BT Server] ${data.toString().trim()}`);
      });

      this.serverProcess.stderr.on('data', (data) => {
        console.error(`[BT Error] ${data.toString().trim()}`);
      });

      this.serverProcess.on('close', (code) => {
        console.log(`[BT] Server exited with code ${code}`);
        this.isConnected = false;
      });

      await new Promise(resolve => setTimeout(resolve, 5000));
      await this.connectToServer();

    } catch (error) {
      console.error('Failed to start Bluetooth server:', error.message);
    }
  }

  async connectToServer() {
    return new Promise((resolve, reject) => {
      this.socketClient = new net.Socket();

      this.socketClient.connect(11111, '127.0.0.1', () => {
        console.log('[BT] Connected to server');
        this.socketClient.write('Webapp Connected');
      });

      this.socketClient.on('data', (data) => {
        const rawData = data.toString();

        if (rawData.includes('Bluetooth Server Connected')) {
          this.isConnected = true;
          resolve();
          return;
        }

        this.messageBuffer += rawData;

        let newlineIndex;
        while ((newlineIndex = this.messageBuffer.indexOf('\n')) !== -1) {
          const messageStr = this.messageBuffer.substring(0, newlineIndex).trim();
          this.messageBuffer = this.messageBuffer.substring(newlineIndex + 1);

          if (messageStr) {
            this.handleIncomingMessage(messageStr, 'socket');
          }
        }
      });

      this.socketClient.on('error', (error) => {
        console.error('[BT] Socket error:', error.message);
        if (!this.isConnected) {
          reject(error);
        }
      });

      this.socketClient.on('close', () => {
        this.isConnected = false;
      });

      setTimeout(() => {
        if (!this.isConnected) {
          reject(new Error('Connection timeout'));
        }
      }, 10000);
    });
  }

  async stop() {
    if (this.socketClient) {
      this.socketClient.destroy();
      this.socketClient = null;
    }

    if (this.serverProcess) {
      this.serverProcess.kill();
      this.serverProcess = null;
    }

    this.isConnected = false;
    console.log('[BT] Server stopped');
  }

  async sendMessage(messageData) {
    try {
      const message = JSON.stringify(messageData) + '\n';

      if (this.bleClient.isConnected) {
        await this.bleClient.sendMessage(message);
        console.log(`[BT Send Client] ${message}`);
      } else if (this.isConnected && this.socketClient) {
        this.socketClient.write(message);
        console.log(`[BT Send Server] ${message}`);
      } else {
        throw new Error('Not connected to any Bluetooth device or server');
      }

      return Promise.resolve({ success: true });
    } catch (error) {
      console.error('[BT] Send error:', error.message);
      throw error;
    }
  }

  async handleIncomingMessage(messageStr, source = 'socket') {
    try {
      const trimmed = messageStr.trim();

      if (source === 'socket') {
        if (trimmed.startsWith('Server: ')) {
          return;
        }
        if (trimmed.startsWith('Echo: ')) {
          const cleanedMessage = trimmed.substring(6);
          console.log(`[BT Recv Socket] ${cleanedMessage}`);
          await this.routeMessage(cleanedMessage);
        }
      } else if (source === 'ble') {
        if (trimmed.startsWith('Echo: ')) {
          return;
        }
        let cleanedMessage = trimmed;
        if (trimmed.startsWith('Server: ')) {
          cleanedMessage = trimmed.substring(8);
        }
        console.log(`[BT Recv BLE] ${cleanedMessage}`);
        await this.routeMessage(cleanedMessage);
      }
    } catch (error) {
      console.error('[BT] Error handling message:', error.message);
    }
  }

  async routeMessage(messageStr) {
    console.log(`[BT] Routing received message: ${messageStr}`);
    try {
      if (!this.messageRouter) return;

      let text = messageStr.trim();
      console.log(`trimmed message: "${text}"`);
      const messageData = JSON.parse(text);
      this.messageRouter.routeViaSocket(messageData, 'bluetooth');
     try{
         const firebaseProtocol = this.messageRouter.protocols?.firebase;
         if (firebaseProtocol) {
             try {
                 const exists = await firebaseProtocol.messageExists(messageData.room, messageData.metadata.messageId);
                 if (!exists) {
                     await firebaseProtocol.sendMessage(messageData);
                 }
             } catch (error) {
                 console.error('[BT] Firebase sync error:', error.message);
             }
         }
     }catch (e) {
        console.error('[BT] Firebase sync error:', e.message);
     }
    } catch (error) {
      console.error('[BT] Error handling message:', error.message);
    }
  }

  async setSelectedDevice(deviceInfo) {
    this.selectedDevice = deviceInfo;

    if (deviceInfo) {
      console.log(`[BT] Connecting to device: ${deviceInfo.name || 'Unknown'} (${deviceInfo.id})`);

      try {
        await this.bleClient.disconnect();

        this.bleClient.onMessage((message) => {
          console.log(`[BT Client] Received notification: ${message}`);
          this.handleIncomingMessage(message, 'ble');
        });

        await this.bleClient.connect(deviceInfo.id);
        console.log(`[BT] ✅ Connected as client to ${deviceInfo.name || deviceInfo.id}`);
      } catch (error) {
        console.error(`[BT] ❌ Failed to connect as client: ${error.message}`);
        throw error;
      }
    }
  }

  getSelectedDevice() {
    return this.selectedDevice;
  }
}

module.exports = BluetoothProtocol;
