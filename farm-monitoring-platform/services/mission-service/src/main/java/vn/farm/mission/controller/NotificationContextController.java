package vn.farm.mission.controller;

import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import vn.farm.mission.service.MissionService;

/** Minimal, service-only context for composing notification emails. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/internal/v1/notification-missions")
public class NotificationContextController {
    private final MissionService missionService;

    @GetMapping("/{missionId}")
    @PreAuthorize("hasRole('SERVICE') and authentication.token.claims['client_id'] == 'notification-service'")
    public Map<String, String> getName(@PathVariable UUID missionId) {
        return Map.of("name", missionService.getMissionById(missionId).getName());
    }
}
