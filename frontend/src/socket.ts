import { io } from "socket.io-client";

const socketUrl =
    import.meta.env.VITE_SOCKET_URL ||
    (import.meta.env.DEV ? "http://localhost:5000" : window.location.origin);

const socket = io(socketUrl, {
    autoConnect: true,
    transports: ["websocket"]
});

export default socket;