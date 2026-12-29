import socket
import threading
from contextlib import suppress

LOCAL_HOST = "127.0.0.1"
CHUNK_BYTES = 65_536


class TcpRelay:
    """Forwards a local port to a store.

    A test stops the relay to copy a store that goes down: the shared container keeps running for
    the other tests. The port stays the same after `start`.
    """

    def __init__(self, target_address: str) -> None:
        host, _, port = target_address.rpartition(":")
        self._target = (host, int(port))
        self._port = 0
        self._listener: socket.socket | None = None
        self._connections: set[socket.socket] = set()
        self._lock = threading.Lock()
        self.start()

    @property
    def address(self) -> str:
        return f"{LOCAL_HOST}:{self._port}"

    def start(self) -> None:
        listener = socket.create_server((LOCAL_HOST, self._port))
        self._port = listener.getsockname()[1]
        self._listener = listener
        threading.Thread(target=self._accept, args=(listener,), daemon=True).start()

    def stop(self) -> None:
        listener, self._listener = self._listener, None
        if listener is not None:
            _disconnect(listener)
        with self._lock:
            connections, self._connections = self._connections, set()
        for connection in connections:
            _disconnect(connection)

    def _accept(self, listener: socket.socket) -> None:
        with suppress(OSError):
            while True:
                client, _ = listener.accept()
                self._forward(listener, client)

    def _forward(self, listener: socket.socket, client: socket.socket) -> None:
        store = socket.create_connection(self._target)
        with self._lock:
            is_stopped = self._listener is not listener
            if not is_stopped:
                self._connections |= {client, store}
        if is_stopped:
            _disconnect(client)
            _disconnect(store)
            return
        for source, destination in ((client, store), (store, client)):
            threading.Thread(target=_copy, args=(source, destination), daemon=True).start()


def _copy(source: socket.socket, destination: socket.socket) -> None:
    with suppress(OSError):
        while content := source.recv(CHUNK_BYTES):
            destination.sendall(content)
    _disconnect(source)
    _disconnect(destination)


def _disconnect(connection: socket.socket) -> None:
    """`shutdown` wakes a thread that waits on the socket; `close` alone does not."""
    with suppress(OSError):
        connection.shutdown(socket.SHUT_RDWR)
    connection.close()
