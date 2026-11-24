
package com.liveconnect.backend.presence;

import org.springframework.stereotype.Service;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class WebSocketPresenceService {

    // username -> active WebSocket session IDs
    private final ConcurrentMap<String, Set<String>> onlineUsers =
            new ConcurrentHashMap<>();

    public void userConnected(String username, String sessionId) {

        AtomicInteger activeSessions = new AtomicInteger();

        onlineUsers.compute(username, (key, sessions) -> {

            if (sessions == null) {
                sessions = ConcurrentHashMap.newKeySet();
            }

            sessions.add(sessionId);

            activeSessions.set(sessions.size());

            return sessions;
        });

        System.out.println(
                username + " connected. Active sessions: "
                        + activeSessions.get()
        );
    }

    public void userDisconnected(String username, String sessionId) {

        AtomicInteger activeSessions = new AtomicInteger();

        onlineUsers.compute(username, (key, sessions) -> {

            if (sessions == null) {
                activeSessions.set(0);
                return null;
            }

            sessions.remove(sessionId);

            activeSessions.set(sessions.size());

            return sessions.isEmpty() ? null : sessions;
        });

        System.out.println(
                username + " disconnected. Active sessions: "
                        + activeSessions.get()
                        + ", Online: "
                        + (activeSessions.get() > 0)
        );
    }

    public boolean isOnline(String username) {

        Set<String> sessions = onlineUsers.get(username);

        return sessions != null && !sessions.isEmpty();
    }

    public Set<String> getOnlineUsers() {
        return Set.copyOf(onlineUsers.keySet());
    }
}
