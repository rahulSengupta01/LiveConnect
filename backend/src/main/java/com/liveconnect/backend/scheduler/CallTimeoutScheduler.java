package com.liveconnect.backend.scheduler;

import com.liveconnect.backend.service.CallService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class CallTimeoutScheduler {

    private final CallService callService;

    @Scheduled(fixedDelay = 5000)
    public void checkExpiredCalls() {
        callService.expireUnansweredCalls();
    }
}