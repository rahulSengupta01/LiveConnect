package com.liveconnect.backend.dto.call;

import com.liveconnect.backend.entity.enums.CallSignalType;
import lombok.Getter;
import lombok.Setter;

import java.util.UUID;

@Getter
@Setter
public class CallSignalRequest {

    private UUID callId;

    private CallSignalType signalType;

    // Used for OFFER and ANSWER
    private String sdp;

    // Used for ICE_CANDIDATE
    private String candidate;
    private String sdpMid;
    private Integer sdpMLineIndex;
}