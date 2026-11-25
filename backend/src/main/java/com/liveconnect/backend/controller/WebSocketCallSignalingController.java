package com.liveconnect.backend.controller;

import com.liveconnect.backend.dto.call.CallSignalRequest;
import com.liveconnect.backend.service.CallSignalingService;

import lombok.RequiredArgsConstructor;

import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Controller
@RequiredArgsConstructor
public class WebSocketCallSignalingController {

    private final CallSignalingService callSignalingService;

    @MessageMapping("/call.signal")
    public void handleCallSignal(
            @Payload CallSignalRequest request,
            Principal principal) {

        callSignalingService.sendSignal(
                principal.getName(),
                request
        );
    }
}