
package com.liveconnect.backend.presence;

import com.liveconnect.backend.service.CallService;

import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionConnectedEvent;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

@Component
public class WebSocketPresenceEventListener {

    private final WebSocketPresenceService presenceService;
    private final CallService callService;

    public WebSocketPresenceEventListener(
            WebSocketPresenceService presenceService,
            CallService callService) {

        this.presenceService = presenceService;
        this.callService = callService;
    }

    @EventListener
    public void handleSessionConnected(SessionConnectedEvent event) {

        StompHeaderAccessor accessor =
                StompHeaderAccessor.wrap(event.getMessage());

        if (event.getUser() == null ||
                accessor.getSessionId() == null) {
            return;
        }

        String username = event.getUser().getName();
        String sessionId = accessor.getSessionId();

        System.out.println(
                "[WS CONNECT] User: " + username
                        + " | Session: " + sessionId
        );

        presenceService.userConnected(username, sessionId);

        // Check for missed calls when the user reconnects.
        callService.notifyPendingMissedCalls(username);
    }

    @EventListener
    public void handleSessionDisconnected(SessionDisconnectEvent event) {

        if (event.getUser() == null ||
                event.getSessionId() == null) {
            return;
        }

        String username = event.getUser().getName();
        String sessionId = event.getSessionId();

        System.out.println(
                "[WS DISCONNECT] User: " + username
                        + " | Session: " + sessionId
        );

        presenceService.userDisconnected(username, sessionId);
    }
}
