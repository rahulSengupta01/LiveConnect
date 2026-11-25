
package com.liveconnect.backend.repository;

import com.liveconnect.backend.entity.Call;
import com.liveconnect.backend.entity.enums.CallStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;


public interface CallRepository extends JpaRepository<Call, UUID> {

    List<Call> findByRecipient_UsernameAndStatusOrderByCreatedAtDesc(
            String username,
            CallStatus status
    );

    List<Call> findByCaller_UsernameOrRecipient_UsernameOrderByCreatedAtDesc(
            String callerUsername,
            String recipientUsername
    );

    Optional<Call> findByIdAndCaller_Username(
            UUID callId,
            String username
    );

    Optional<Call> findByIdAndRecipient_Username(
            UUID callId,
            String username
    );
    @Lock(LockModeType.PESSIMISTIC_WRITE)
@Query("""
    SELECT c FROM Call c
    WHERE c.status = :status
    AND c.createdAt < :cutoff
    ORDER BY c.createdAt ASC
    """)
List<Call> findExpiredCalls(
        @Param("status") CallStatus status,
        @Param("cutoff") LocalDateTime cutoff
);

    // Find missed calls whose notifications have not been sent.
    List<Call> findByRecipient_UsernameAndStatusAndMissedNotificationSentAtIsNullOrderByCreatedAtAsc(
            String username,
            CallStatus status
    );
}
