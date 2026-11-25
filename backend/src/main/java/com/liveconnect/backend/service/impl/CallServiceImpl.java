
package com.liveconnect.backend.service.impl;

import com.liveconnect.backend.dto.call.CallNotification;
import com.liveconnect.backend.dto.call.CallResponse;
import com.liveconnect.backend.dto.call.InitiateCallRequest;

import com.liveconnect.backend.entity.Call;
import com.liveconnect.backend.entity.User;

import com.liveconnect.backend.entity.enums.CallEvent;
import com.liveconnect.backend.entity.enums.CallStatus;

import com.liveconnect.backend.presence.WebSocketPresenceService;

import com.liveconnect.backend.repository.CallRepository;
import com.liveconnect.backend.repository.UserRepository;

import com.liveconnect.backend.service.CallService;

import lombok.RequiredArgsConstructor;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class CallServiceImpl implements CallService {

    private final CallRepository callRepository;
    private final UserRepository userRepository;
    private final WebSocketPresenceService presenceService;
    private final SimpMessagingTemplate messagingTemplate;

    // Send a private notification to a particular user
    private void sendCallNotification(
            String username,
            CallEvent event,
            CallResponse response) {

        CallNotification notification = CallNotification.builder()
                .event(event)
                .call(response)
                .build();

        messagingTemplate.convertAndSendToUser(
                username,
                "/queue/call-events",
                notification
        );
    }

    // 1. Initiate a call
    @Override
    public CallResponse initiateCall(
            String callerUsername,
            InitiateCallRequest request) {

        User caller = userRepository.findByUsername(callerUsername)
                .orElseThrow(() -> new RuntimeException("Caller not found"));

        User recipient = userRepository.findByUsername(request.getRecipientUsername())
                .orElseThrow(() -> new RuntimeException("Recipient not found"));

        if (caller.getUsername().equals(recipient.getUsername())) {
            throw new RuntimeException("You cannot call yourself");
        }

        boolean recipientOnline =
                presenceService.isOnline(recipient.getUsername());

        CallStatus status = recipientOnline
                ? CallStatus.RINGING
                : CallStatus.MISSED;

        Call call = Call.builder()
                .caller(caller)
                .recipient(recipient)
                .callType(request.getCallType())
                .status(status)
                .build();

        Call savedCall = callRepository.save(call);

        CallResponse response = mapToResponse(savedCall);

        // Notify recipient if they are online
        if (recipientOnline) {
            sendCallNotification(
                    recipient.getUsername(),
                    CallEvent.INCOMING_CALL,
                    response
            );
        }

        return response;
    }

    // 2. Accept an incoming call
    @Override
    public CallResponse acceptCall(String username, UUID callId) {

        Call call = callRepository.findByIdAndRecipient_Username(callId, username)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        if (call.getStatus() != CallStatus.RINGING) {
            throw new RuntimeException("This call is no longer ringing");
        }

        call.setStatus(CallStatus.ACCEPTED);
        call.setAnsweredAt(LocalDateTime.now());

        Call savedCall = callRepository.save(call);

        CallResponse response = mapToResponse(savedCall);

        // Notify caller that recipient accepted
        sendCallNotification(
                call.getCaller().getUsername(),
                CallEvent.CALL_ACCEPTED,
                response
        );

        return response;
    }

    // 3. Reject an incoming call
    @Override
    public CallResponse rejectCall(String username, UUID callId) {

        Call call = callRepository.findByIdAndRecipient_Username(callId, username)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        if (call.getStatus() != CallStatus.RINGING) {
            throw new RuntimeException("This call is no longer ringing");
        }

        call.setStatus(CallStatus.REJECTED);
        call.setEndedAt(LocalDateTime.now());

        Call savedCall = callRepository.save(call);

        CallResponse response = mapToResponse(savedCall);

        // Notify caller that recipient rejected
        sendCallNotification(
                call.getCaller().getUsername(),
                CallEvent.CALL_REJECTED,
                response
        );

        return response;
    }

    // 4. Cancel an outgoing call
    @Override
    public CallResponse cancelCall(String username, UUID callId) {

        Call call = callRepository.findByIdAndCaller_Username(callId, username)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        if (call.getStatus() != CallStatus.RINGING) {
            throw new RuntimeException("Only ringing calls can be cancelled");
        }

        call.setStatus(CallStatus.CANCELLED);
        call.setEndedAt(LocalDateTime.now());

        Call savedCall = callRepository.save(call);

        CallResponse response = mapToResponse(savedCall);

        // Notify recipient that caller cancelled
        sendCallNotification(
                call.getRecipient().getUsername(),
                CallEvent.CALL_CANCELLED,
                response
        );

        return response;
    }

    // 5. End an accepted call
    @Override
    public CallResponse endCall(String username, UUID callId) {

        Call call = callRepository.findById(callId)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        boolean isParticipant =
                call.getCaller().getUsername().equals(username)
                || call.getRecipient().getUsername().equals(username);

        if (!isParticipant) {
            throw new RuntimeException("You are not a participant in this call");
        }

        if (call.getStatus() != CallStatus.ACCEPTED) {
            throw new RuntimeException("Only accepted calls can be ended");
        }

        call.setStatus(CallStatus.ENDED);
        call.setEndedAt(LocalDateTime.now());

        Call savedCall = callRepository.save(call);

        CallResponse response = mapToResponse(savedCall);

        // Notify the other participant
        String otherUsername =
                call.getCaller().getUsername().equals(username)
                        ? call.getRecipient().getUsername()
                        : call.getCaller().getUsername();

        sendCallNotification(
                otherUsername,
                CallEvent.CALL_ENDED,
                response
        );

        return response;
    }

    // 6. Notify a user about pending missed calls after reconnecting
    @Override
    public void notifyPendingMissedCalls(String username) {

        List<Call> missedCalls =
                callRepository
                        .findByRecipient_UsernameAndStatusAndMissedNotificationSentAtIsNullOrderByCreatedAtAsc(
                                username,
                                CallStatus.MISSED
                        );

        for (Call call : missedCalls) {

            CallResponse response = mapToResponse(call);

            // Send missed-call notification to the reconnecting user.
            sendCallNotification(
                    username,
                    CallEvent.CALL_MISSED,
                    response
            );

            // Mark notification as sent to prevent repeated notifications.
            call.setMissedNotificationSentAt(LocalDateTime.now());

            callRepository.save(call);

            System.out.println(
                    "[MISSED CALL] Notification sent to: "
                            + username
                            + " | Call ID: "
                            + call.getId()
            );
        }
    }
    @Override
public void expireUnansweredCalls() {

    LocalDateTime cutoff = LocalDateTime.now().minusSeconds(30);

    List<Call> expiredCalls = callRepository.findExpiredCalls(
            CallStatus.RINGING,
            cutoff
    );

    for (Call call : expiredCalls) {

        // Change the call status.
        call.setStatus(CallStatus.MISSED);
        call.setEndedAt(LocalDateTime.now());

        CallResponse response = mapToResponse(call);

        // Notify the caller that nobody answered.
        sendCallNotification(
                call.getCaller().getUsername(),
                CallEvent.CALL_NO_ANSWER,
                response
        );

        // Notify the recipient if they are online.
        if (presenceService.isOnline(call.getRecipient().getUsername())) {

            sendCallNotification(
                    call.getRecipient().getUsername(),
                    CallEvent.CALL_MISSED,
                    response
            );

            call.setMissedNotificationSentAt(LocalDateTime.now());
        }

        callRepository.save(call);

        System.out.println(
                "[CALL TIMEOUT] Call expired: " + call.getId()
        );
    }
}


    // Convert Call entity to CallResponse DTO
    private CallResponse mapToResponse(Call call) {

        return CallResponse.builder()
                .callId(call.getId())
                .callerUsername(call.getCaller().getUsername())
                .recipientUsername(call.getRecipient().getUsername())
                .callType(call.getCallType())
                .status(call.getStatus())
                .createdAt(call.getCreatedAt())
                .answeredAt(call.getAnsweredAt())
                .endedAt(call.getEndedAt())
                .build();
    }
}
