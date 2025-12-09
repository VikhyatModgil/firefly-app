const {ENVIRONMENT} = require("../environment");
const admin = require('firebase-admin');

class FirebaseProtocol {
    constructor() {
        this.configure({});
        this.io = null;
        this.messageRouter = null;
        this.listeners = new Map();
        this.serverId = `server_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        console.log(`Firebase Protocol initialized with serverId: ${this.serverId}`);
    }

    configure() {
        console.log('Firebase configuring..');
        try {
            if (admin.apps.length === 0) {
                const serviceAccount = ENVIRONMENT.firebaseServiceAccount;
                admin.initializeApp({
                    credential: admin.credential.cert(serviceAccount),
                    projectId: 'firefly-networks',
                    databaseURL: 'https://firefly-networks-default-rtdb.firebaseio.com'
                });
                console.log('Firebase Admin SDK initialized successfully for project:', 'firefly-networks');
                this.database = admin.database();
                this.initialized = true;
            } else {
                console.log('Firebase Admin SDK already initialized. Skipping re-initialization.');
                this.database = admin.database();
                this.initialized = true;
            }
            return true;
        } catch (error) {
            console.error('Firebase configuration failed:', error.message);
            this.initialized = false;
            throw new Error(`Failed to initialize Firebase Admin SDK: ${error.message}`);
        }
    }

    setSocketIO(io) {
        this.io = io;
        console.log('Socket.IO instance attached to Firebase protocol');
    }

    setMessageRouter(messageRouter) {
        this.messageRouter = messageRouter;
        console.log('MessageRouter attached to Firebase protocol');
    }

    async sendMessage(messageData) {
        if (!this.initialized) {
            this.configure({});
        }

        try {
            const { room, name, text, time, metadata } = messageData;
            const timestamp = time ? new Date(time).getTime() : Date.now();
            const messageId = metadata?.messageId || null;

            const messageRef = this.database.ref(`messages/${room}`).push();
            await messageRef.set({
                name,
                text,
                time: timestamp,
                serverId: this.serverId,
                messageId: messageId
            });

            console.log(`Message written to Firebase DB: ${room}/${messageRef.key}`);

            try {
                const fcmMessage = {
                    notification: {
                        title: `${name} in ${room}`,
                        body: text
                    },
                    topic: room
                };
                await admin.messaging().send(fcmMessage);
                console.log('FCM notification sent successfully');
            } catch (fcmError) {
                console.log('FCM notification skipped:', fcmError.message);
            }

            return { success: true, messageId: messageRef.key };
        } catch (error) {
            console.error('Firebase send error:', error);
            throw error;
        }
    }

    async startListening(room) {
        if (!this.initialized) {
            this.configure({});
        }

        if (this.listeners.has(room)) {
            console.log(`Already listening to room: ${room}`);
            return;
        }

        console.log(`Starting Firebase listener for room: ${room}`);

        try {
            const messagesRef = this.database.ref(`messages/${room}`);

            const recentSnapshot = await messagesRef.orderByChild('time').limitToLast(50).once('value');
            const recentMessages = [];
            recentSnapshot.forEach((childSnapshot) => {
                const msg = childSnapshot.val();
                recentMessages.push({
                    name: msg.name,
                    text: msg.text,
                    time: new Date(msg.time).toISOString(),
                    room: room
                });
            });

            if (this.io && recentMessages.length > 0) {
                console.log(`Sending ${recentMessages.length} recent messages from Firebase for room: ${room}`);
                recentMessages.forEach(msg => {
                    this.io.to(room).emit('message', msg);
                });
            }

            const startTime = Date.now();
            const listener = messagesRef.orderByChild('time').startAfter(startTime).on('child_added', (snapshot) => {
                const messageData = snapshot.val();
                const messageId = snapshot.key;

                console.log(`NEW Firebase message received in ${room}:`, messageId, 'serverId:', messageData.serverId, 'ourServerId:', this.serverId);

                if (messageData.serverId === this.serverId) {
                    console.log(`Skipping message from our own server: ${messageId}`);
                    return;
                }

                const formattedMessage = {
                    name: messageData.name,
                    text: messageData.text,
                    time: new Date(messageData.time).toISOString(),
                    room: room
                };

                if (this.io) {
                    this.io.to(room).emit('message', formattedMessage);
                    console.log(`Broadcasted Firebase message to Socket.IO room: ${room}`);
                }

                if (this.messageRouter) {
                    const bluetoothProtocol = this.messageRouter.protocols?.bluetooth;
                    if (bluetoothProtocol && (bluetoothProtocol.isConnected || bluetoothProtocol.bleClient?.isConnected)) {
                        console.log(`Forwarding Firebase message to Bluetooth clients...`);
                        bluetoothProtocol.sendMessage(formattedMessage)
                            .then(() => {
                                console.log(`Firebase message forwarded to Bluetooth successfully`);
                            })
                            .catch(err => {
                                console.error(`Failed to forward Firebase message to Bluetooth:`, err.message);
                            });
                    }
                }
            });

            this.listeners.set(room, { ref: messagesRef, listener, startTime });
            console.log(`Firebase listener active for room: ${room}`);
        } catch (error) {
            console.error(`Error starting Firebase listener for room ${room}:`, error);
        }
    }

    stopListening(room) {
        if (this.listeners.has(room)) {
            const { ref } = this.listeners.get(room);
            ref.off('child_added');
            this.listeners.delete(room);
            console.log(`Stopped listening to Firebase room: ${room}`);
        }
    }

    async getMessages(room, limit = 100) {
        if (!this.initialized) {
            this.configure({});
        }

        try {
            const messagesRef = this.database.ref(`messages/${room}`);
            const snapshot = await messagesRef.orderByChild('time').limitToLast(limit).once('value');

            const messages = [];
            snapshot.forEach((childSnapshot) => {
                const msg = childSnapshot.val();
                messages.push({
                    name: msg.name,
                    text: msg.text,
                    time: new Date(msg.time).toISOString()
                });
            });

            return messages;
        } catch (error) {
            console.error('Error fetching messages from Firebase:', error);
            return [];
        }
    }

    async messageExists(room, messageId) {
        if (!this.initialized) {
            this.configure({});
        }

        try {
            const messagesRef = this.database.ref(`messages/${room}`);
            const snapshot = await messagesRef.orderByChild('messageId').equalTo(messageId).once('value');

            const exists = snapshot.exists();
            if (exists) {
                console.log(`Message ${messageId} already exists in Firebase room ${room}`);
            }
            return exists;
        } catch (error) {
            console.error('Error checking message existence in Firebase:', error);
            return false;
        }
    }
}

module.exports = FirebaseProtocol;
