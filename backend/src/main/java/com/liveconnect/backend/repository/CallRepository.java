
package com.liveconnect.backend.repository;

import com.liveconnect.backend.entity.Call;
import com.liveconnect.backend.entity.enums.CallStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CallRepository extends JpaRepository<Call, UUID> {

    // Find incoming calls for a recipient with a particular status
    List<Call> findByRecipient_UsernameAndStatusOrderByCreatedAtDesc(
            String username,
            CallStatus status
    );

    // Find all calls involving a user (caller or recipient)
    List<Call> findByCaller_UsernameOrRecipient_UsernameOrderByCreatedAtDesc(
            String callerUsername,
            String recipientUsername
    );

    // Find a call only if the logged-in user is its caller
    Optional<Call> findByIdAndCaller_Username(
            UUID callId,
            String username
    );

    // Find a call only if the logged-in user is its recipient
    Optional<Call> findByIdAndRecipient_Username(
            UUID callId,
            String username
    );
}
