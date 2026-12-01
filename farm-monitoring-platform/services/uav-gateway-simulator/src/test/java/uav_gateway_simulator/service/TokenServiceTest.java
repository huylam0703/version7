package uav_gateway_simulator.service;

import org.junit.jupiter.api.Test;
import uav_gateway_simulator.client.AuthClient;
import uav_gateway_simulator.dto.response.TokenResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class TokenServiceTest {
    @Test
    void cachesValidTokenAndRenewsAfterInvalidation() {
        var auth = mock(AuthClient.class);
        when(auth.requestToken()).thenReturn(
                new TokenResponse("first", "Bearer", 3600, ""),
                new TokenResponse("second", "Bearer", 3600, ""));
        var service = new TokenService(auth);
        assertEquals("first", service.getAccessToken());
        assertEquals("first", service.getAccessToken());
        service.invalidateToken();
        assertEquals("second", service.getAccessToken());
        verify(auth, times(2)).requestToken();
    }

    @Test
    void refreshesTokenInsideExpiryBufferWithoutWaitingFor401() {
        var auth = mock(AuthClient.class);
        when(auth.requestToken()).thenReturn(
                new TokenResponse("expiring", "Bearer", 30, ""),
                new TokenResponse("renewed", "Bearer", 3600, ""));
        var service = new TokenService(auth);
        assertEquals("expiring", service.getAccessToken());
        assertEquals("renewed", service.getAccessToken());
        verify(auth, times(2)).requestToken();
    }
}
