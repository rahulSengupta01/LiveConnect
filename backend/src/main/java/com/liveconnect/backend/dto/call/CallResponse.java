
package com.liveconnect.backend.dto.call;

import com.liveconnect.backend.entity.enums.CallStatus;
import com.liveconnect.backend.entity.enums.CallType;
import lombok.Builder;
import lombok.Getter;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Builder
public class CallResponse {

    private UUID callId;

    private String callerUsername;

    private String recipientUsername;

    private CallType callType;

    private CallStatus status;

    private LocalDateTime createdAt;

    private LocalDateTime answeredAt;

    private LocalDateTime endedAt;
}
