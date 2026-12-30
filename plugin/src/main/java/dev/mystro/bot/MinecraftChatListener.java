package dev.mystro.bot;

import dev.mystro.bot.MystroBotPlugin;
import io.papermc.paper.event.player.AsyncChatEvent;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;

public final class MinecraftChatListener
implements Listener {
    private final MystroBotPlugin plugin;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3L)).build();

    public MinecraftChatListener(MystroBotPlugin plugin) {
        this.plugin = plugin;
    }

    @EventHandler(priority=EventPriority.MONITOR, ignoreCancelled=true)
    public void onChat(AsyncChatEvent event) {
        if (!this.plugin.getConfig().getBoolean("m2d.enabled", true)) {
            return;
        }
        int port = this.plugin.getConfig().getInt("m2d.port", 8765);
        String secret = this.plugin.getConfig().getString("m2d.secret", "");
        String name = event.getPlayer().getName();
        String message = PlainTextComponentSerializer.plainText().serialize(event.message());
        if (message.isBlank()) {
            return;
        }
        String body = "{\"name\":\"" + this.escape(name) + "\",\"message\":\"" + this.escape(message) + "\"}";
        HttpRequest.Builder req = HttpRequest.newBuilder().uri(URI.create("http://127.0.0.1:" + port + "/chat")).timeout(Duration.ofSeconds(4L)).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        if (!secret.isBlank()) {
            req.header("x-m2d-secret", secret);
        }
        this.http.sendAsync(req.build(), HttpResponse.BodyHandlers.discarding()).exceptionally(e -> {
            this.plugin.getLogger().fine("m2d relay failed: " + e.getMessage());
            return null;
        });
    }

    private String escape(String s) {
        StringBuilder out = new StringBuilder(s.length() + 8);
        block7: for (int i = 0; i < s.length(); ++i) {
            char c = s.charAt(i);
            switch (c) {
                case '\"': {
                    out.append("\\\"");
                    continue block7;
                }
                case '\\': {
                    out.append("\\\\");
                    continue block7;
                }
                case '\n': {
                    out.append("\\n");
                    continue block7;
                }
                case '\r': {
                    out.append("\\r");
                    continue block7;
                }
                case '\t': {
                    out.append("\\t");
                    continue block7;
                }
                default: {
                    if (c < ' ') {
                        out.append(String.format("\\u%04x", c));
                        continue block7;
                    }
                    out.append(c);
                }
            }
        }
        return out.toString();
    }
}
