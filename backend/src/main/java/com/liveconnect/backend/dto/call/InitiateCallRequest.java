
package com.liveconnect.backend.dto.call;

import com.liveconnect.backend.entity.enums.CallType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class InitiateCallRequest {

    @NotBlank
    private String recipientUsername;

    @NotNull
    private CallType callType;
}
