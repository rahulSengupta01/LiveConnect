
package com.liveconnect.backend.dto.call;

import com.liveconnect.backend.entity.enums.CallEvent;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class CallNotification {

    private CallEvent event;

    private CallResponse call;
}
