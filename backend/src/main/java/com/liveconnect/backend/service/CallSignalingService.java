package com.liveconnect.backend.service;

import com.liveconnect.backend.dto.call.CallSignalRequest;

public interface CallSignalingService {

    void sendSignal(String username, CallSignalRequest request);
}