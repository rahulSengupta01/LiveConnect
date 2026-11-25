package com.liveconnect.backend.dto.call;

import com.liveconnect.backend.entity.enums.CallSignalType;
import lombok.Builder;
import lombok.Getter;

import java.util.UUID;

@Getter
@Builder
public class CallSignalNotification {

    private UUID callId;

    private String fromUsername;

    private CallSignalType signalType;

    private String sdp;

    private String candidate;

    private String sdpMid;

    private Integer sdpMLineIndex;
}