
package com.liveconnect.backend.controller;

import com.liveconnect.backend.dto.call.CallResponse;
import com.liveconnect.backend.dto.call.InitiateCallRequest;
import com.liveconnect.backend.service.CallService;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.UUID;

@RestController
@RequestMapping("/api/calls")
@RequiredArgsConstructor
public class CallController {

    private final CallService callService;

    // Initiate an audio/video call
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CallResponse initiateCall(
            @Valid @RequestBody InitiateCallRequest request,
            Principal principal) {

        return callService.initiateCall(
                principal.getName(),
                request
        );
    }

    // Accept an incoming call
    @PostMapping("/{callId}/accept")
    public CallResponse acceptCall(
            @PathVariable UUID callId,
            Principal principal) {

        return callService.acceptCall(
                principal.getName(),
                callId
        );
    }

    // Reject an incoming call
    @PostMapping("/{callId}/reject")
    public CallResponse rejectCall(
            @PathVariable UUID callId,
            Principal principal) {

        return callService.rejectCall(
                principal.getName(),
                callId
        );
    }

    // Cancel an outgoing call
    @PostMapping("/{callId}/cancel")
    public CallResponse cancelCall(
            @PathVariable UUID callId,
            Principal principal) {

        return callService.cancelCall(
                principal.getName(),
                callId
        );
    }

    // End an accepted call
    @PostMapping("/{callId}/end")
    public CallResponse endCall(
            @PathVariable UUID callId,
            Principal principal) {

        return callService.endCall(
                principal.getName(),
                callId
        );
    }
}
