package vn.farm.mission.dto.response;

public record MissionSummaryResponse(long total, long draft, long planned,
                                     long running, long completed, long partial, long failed, long cancelled) {}
