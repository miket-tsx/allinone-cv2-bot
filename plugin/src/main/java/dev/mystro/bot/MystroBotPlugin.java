package dev.mystro.bot;

import dev.mystro.bot.MinecraftChatListener;
import dev.mystro.bot.TarGz;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitOption;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.OpenOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileAttribute;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.event.Listener;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.java.JavaPlugin;

public final class MystroBotPlugin
extends JavaPlugin
implements CommandExecutor,
TabCompleter {
    private static final String[] ACTIONS = new String[]{"start", "stop", "restart", "status", "logs"};
    private static final int LOG_LINES = 300;
    private final Deque<String> logRing = new ArrayDeque<String>();
    private Process process;
    private Thread watchdog;
    private volatile boolean shouldRun;
    private volatile long generation;
    private Instant startedAt;
    private Path botDir;
    private Path runtimeDir;
    private String resolvedNode;

    public void onEnable() {
        this.saveDefaultConfig();
        this.botDir = this.getDataFolder().toPath().toAbsolutePath().resolve("bot");
        this.runtimeDir = this.getDataFolder().toPath().toAbsolutePath().resolve("runtime");
        try {
            this.extractBotFiles();
            this.extractNodeModules();
            this.resolvedNode = this.resolveNode();
        }
        catch (Exception e) {
            this.getLogger().severe("Setup failed: " + e.getMessage());
            e.printStackTrace();
        }
        if (this.getCommand("mystrobot") != null) {
            this.getCommand("mystrobot").setExecutor((CommandExecutor)this);
            this.getCommand("mystrobot").setTabCompleter((TabCompleter)this);
        }
        try {
            this.getServer().getPluginManager().registerEvents((Listener)new MinecraftChatListener(this), (Plugin)this);
        }
        catch (Throwable t) {
            this.getLogger().warning("Minecraft chat bridge listener unavailable: " + t.getMessage());
        }
        this.getLogger().info("MystroBot ready. node=" + (this.resolvedNode == null ? "missing" : this.resolvedNode));
        if (this.getConfig().getBoolean("autostart", true)) {
            this.startBot();
        }
    }

    public void onDisable() {
        this.stopBot(true);
    }

    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        String action;
        if (!sender.hasPermission("mystrobot.admin")) {
            sender.sendMessage(String.valueOf(ChatColor.RED) + "You do not have permission to manage the bot.");
            return true;
        }
        switch (action = args.length == 0 ? "status" : args[0].toLowerCase(Locale.ROOT)) {
            case "start": {
                if (this.isRunning()) {
                    sender.sendMessage(String.valueOf(ChatColor.YELLOW) + "Bot is already running (pid " + this.process.pid() + ").");
                    break;
                }
                sender.sendMessage(this.startBot() ? String.valueOf(ChatColor.GREEN) + "Bot starting..." : String.valueOf(ChatColor.RED) + "Could not start the bot. Check the console.");
                break;
            }
            case "stop": {
                if (!this.isRunning()) {
                    sender.sendMessage(String.valueOf(ChatColor.YELLOW) + "Bot is not running.");
                    break;
                }
                this.stopBot(false);
                sender.sendMessage(String.valueOf(ChatColor.GREEN) + "Bot stopped.");
                break;
            }
            case "restart": {
                this.stopBot(false);
                sender.sendMessage(this.startBot() ? String.valueOf(ChatColor.GREEN) + "Bot restarting..." : String.valueOf(ChatColor.RED) + "Restart failed. Check the console.");
                break;
            }
            case "status": {
                if (this.isRunning()) {
                    long secs = this.startedAt == null ? 0L : Duration.between(this.startedAt, Instant.now()).getSeconds();
                    sender.sendMessage(String.valueOf(ChatColor.GREEN) + "Bot online" + String.valueOf(ChatColor.GRAY) + " | pid " + this.process.pid() + " | up " + this.formatUptime(secs) + " | node " + this.resolvedNode);
                    break;
                }
                sender.sendMessage(String.valueOf(ChatColor.RED) + "Bot offline" + String.valueOf(ChatColor.GRAY) + " | node " + (this.resolvedNode == null ? "missing" : this.resolvedNode));
                break;
            }
            case "logs": {
                int lines = args.length > 1 ? this.parseLines(args[1]) : 20;
                List<String> snapshot = this.snapshotLogs(lines);
                if (snapshot.isEmpty()) {
                    sender.sendMessage(String.valueOf(ChatColor.GRAY) + "No log output yet.");
                    break;
                }
                sender.sendMessage(String.valueOf(ChatColor.DARK_AQUA) + "--- bot log (last " + snapshot.size() + ") ---");
                for (String line : snapshot) {
                    sender.sendMessage(String.valueOf(ChatColor.GRAY) + line);
                }
                break;
            }
            default: {
                sender.sendMessage(String.valueOf(ChatColor.RED) + "Usage: /mystrobot <start|stop|restart|status|logs>");
            }
        }
        return true;
    }

    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (args.length == 1) {
            String prefix = args[0].toLowerCase(Locale.ROOT);
            ArrayList<String> out = new ArrayList<String>();
            for (String a : ACTIONS) {
                if (!a.startsWith(prefix)) continue;
                out.add(a);
            }
            return out;
        }
        if (args.length == 2 && args[0].equalsIgnoreCase("logs")) {
            return List.of("10", "20", "50", "100");
        }
        return List.of();
    }

    private boolean startBot() {
        if (this.isRunning()) {
            return true;
        }
        if (this.resolvedNode == null) {
            try {
                this.resolvedNode = this.resolveNode();
            }
            catch (Exception e) {
                this.getLogger().severe("Node is unavailable: " + e.getMessage());
                return false;
            }
        }
        if (this.resolvedNode == null) {
            this.getLogger().severe("Node is unavailable. Install Node 22.5+ or set node-path in config.yml.");
            return false;
        }
        if (!Files.isRegularFile(this.botDir.resolve("src/index.js"), new LinkOption[0])) {
            this.getLogger().severe("Bot files are missing from " + String.valueOf(this.botDir));
            return false;
        }
        this.shouldRun = true;
        long gen = ++this.generation;
        try {
            this.process = this.launch();
            this.startedAt = Instant.now();
            this.pumpLogs(this.process);
            this.startWatchdog(gen);
            this.getLogger().info("Discord bot started (pid " + this.process.pid() + ").");
            return true;
        }
        catch (IOException e) {
            this.shouldRun = false;
            this.getLogger().severe("Could not start the bot: " + e.getMessage());
            return false;
        }
    }

    private Process launch() throws IOException {
        ProcessBuilder pb = new ProcessBuilder(this.resolvedNode, "src/index.js");
        pb.directory(this.botDir.toFile());
        pb.redirectErrorStream(true);
        pb.environment().put("NODE_ENV", "production");
        ConfigurationSection envSection = this.getConfig().getConfigurationSection("env");
        if (envSection != null) {
            for (Map.Entry entry : envSection.getValues(false).entrySet()) {
                pb.environment().put((String)entry.getKey(), String.valueOf(entry.getValue()));
            }
        }
        pb.environment().put("M2D_HTTP_PORT", String.valueOf(this.getConfig().getInt("m2d.port", 8765)));
        String secret = this.getConfig().getString("m2d.secret", "");
        if (secret != null && !secret.isBlank()) {
            pb.environment().put("M2D_SECRET", secret);
        }
        String panelUrl = this.getConfig().getString("panel.url", "");
        String panelKey = this.getConfig().getString("panel.api-key", "");
        String panelServer = this.getConfig().getString("panel.server-id", "");
        if (panelUrl != null && !panelUrl.isBlank()) {
            pb.environment().put("PANEL_URL", panelUrl);
        }
        if (panelKey != null && !panelKey.isBlank()) {
            pb.environment().put("PANEL_API_KEY", panelKey);
        }
        if (panelServer != null && !panelServer.isBlank()) {
            pb.environment().put("PANEL_SERVER_ID", panelServer);
        }
        return pb.start();
    }

    private void startWatchdog(long gen) {
        this.watchdog = new Thread(() -> {
            Process current;
            while (this.shouldRun && gen == this.generation && (current = this.process) != null) {
                int code;
                try {
                    code = current.waitFor();
                }
                catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
                if (!this.shouldRun || gen != this.generation) break;
                this.getLogger().warning("Discord bot exited with code " + code + ".");
                if (!this.getConfig().getBoolean("restart-on-exit", true)) {
                    this.shouldRun = false;
                    break;
                }
                int delay = Math.max(1, this.getConfig().getInt("restart-delay-seconds", 5));
                this.getLogger().info("Restarting in " + delay + "s...");
                try {
                    TimeUnit.SECONDS.sleep(delay);
                    if (!this.shouldRun || gen != this.generation) break;
                    this.process = this.launch();
                    this.startedAt = Instant.now();
                    this.pumpLogs(this.process);
                    this.getLogger().info("Discord bot restarted (pid " + this.process.pid() + ").");
                }
                catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
                catch (IOException e) {
                    this.getLogger().severe("Restart failed: " + e.getMessage());
                    break;
                }
            }
        }, "MystroBot-Watchdog");
        this.watchdog.setDaemon(true);
        this.watchdog.start();
    }

    private void stopBot(boolean fromDisable) {
        this.shouldRun = false;
        ++this.generation;
        Process current = this.process;
        if (current != null && current.isAlive()) {
            current.destroy();
            try {
                if (!current.waitFor(8L, TimeUnit.SECONDS)) {
                    current.destroyForcibly();
                    current.waitFor(3L, TimeUnit.SECONDS);
                }
            }
            catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                current.destroyForcibly();
            }
        }
        this.process = null;
        this.startedAt = null;
        if (!fromDisable) {
            this.getLogger().info("Discord bot stopped.");
        }
    }

    private boolean isRunning() {
        return this.process != null && this.process.isAlive();
    }

    private void pumpLogs(Process p) {
        Thread t = new Thread(() -> {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8));){
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.isBlank()) continue;
                    this.getLogger().info("[bot] " + line);
                    this.appendLog(line);
                }
            }
            catch (IOException iOException) {
                // empty catch block
            }
        }, "MystroBot-Log");
        t.setDaemon(true);
        t.start();
    }

    private synchronized void appendLog(String line) {
        this.logRing.addLast(line);
        while (this.logRing.size() > 300) {
            this.logRing.removeFirst();
        }
    }

    private synchronized List<String> snapshotLogs(int lines) {
        ArrayList<String> all = new ArrayList<String>(this.logRing);
        int from = Math.max(0, all.size() - lines);
        return all.subList(from, all.size());
    }

    private int parseLines(String raw) {
        try {
            return Math.max(1, Math.min(300, Integer.parseInt(raw)));
        }
        catch (NumberFormatException e) {
            return 20;
        }
    }

    private String formatUptime(long seconds) {
        long h = seconds / 3600L;
        long m = seconds % 3600L / 60L;
        long s = seconds % 60L;
        if (h > 0L) {
            return h + "h " + m + "m";
        }
        if (m > 0L) {
            return m + "m " + s + "s";
        }
        return s + "s";
    }

    private void extractBotFiles() throws IOException {
        Files.createDirectories(this.botDir, new FileAttribute[0]);
        List<String> index = this.readIndex();
        if (index.isEmpty()) {
            this.getLogger().warning("bot-index.txt is missing from the jar.");
            return;
        }
        int written = 0;
        for (String relative : index) {
            Path target = this.botDir.resolve(relative).normalize();
            if (!target.startsWith(this.botDir) || relative.startsWith("data/") && Files.exists(target, new LinkOption[0]) || relative.equals(".env") && Files.exists(target, new LinkOption[0]) && this.getConfig().getString("token", "").isBlank()) continue;
            InputStream in = this.getResource("bot/" + relative);
            try {
                if (in == null) continue;
                Files.createDirectories(target.getParent(), new FileAttribute[0]);
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
                ++written;
            }
            finally {
                if (in == null) continue;
                in.close();
            }
        }
        this.applyTokenOverride();
        this.getLogger().info("Bot files ready (" + written + " written).");
    }

    private void applyTokenOverride() throws IOException {
        String token = this.getConfig().getString("token", "");
        if (token == null || token.isBlank()) {
            return;
        }
        Path env = this.botDir.resolve(".env");
        List<Object> lines = Files.exists(env, new LinkOption[0]) ? Files.readAllLines(env, StandardCharsets.UTF_8) : new ArrayList();
        boolean replaced = false;
        for (int i = 0; i < lines.size(); ++i) {
            if (!((String)lines.get(i)).startsWith("DISCORD_TOKEN=")) continue;
            lines.set(i, "DISCORD_TOKEN=" + token.trim());
            replaced = true;
            break;
        }
        if (!replaced) {
            lines.add("DISCORD_TOKEN=" + token.trim());
        }
        Files.write(env, lines, StandardCharsets.UTF_8, new OpenOption[0]);
    }

    private List<String> readIndex() throws IOException {
        ArrayList<String> out = new ArrayList<String>();
        try (InputStream in = this.getResource("bot-index.txt");){
            if (in == null) {
                ArrayList<String> arrayList = out;
                return arrayList;
            }
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));){
                String line;
                while ((line = reader.readLine()) != null) {
                    if ((line = line.trim()).isEmpty() || line.startsWith("#")) continue;
                    out.add(line);
                }
            }
        }
        return out;
    }

    private void extractNodeModules() throws IOException {
        Path modules = this.botDir.resolve("node_modules");
        if (Files.isDirectory(modules, new LinkOption[0])) {
            return;
        }
        try (InputStream in = this.getResource("bot-node_modules.zip");){
            if (in == null) {
                this.getLogger().warning("Bundled node_modules.zip is missing; run npm install in " + String.valueOf(this.botDir));
                return;
            }
            this.getLogger().info("Extracting bundled node_modules...");
            try (ZipInputStream zip = new ZipInputStream(in);){
                ZipEntry entry;
                while ((entry = zip.getNextEntry()) != null) {
                    Path target = this.botDir.resolve(entry.getName()).normalize();
                    if (!target.startsWith(this.botDir)) continue;
                    if (entry.isDirectory()) {
                        Files.createDirectories(target, new FileAttribute[0]);
                    } else {
                        Files.createDirectories(target.getParent(), new FileAttribute[0]);
                        Files.copy(zip, target, StandardCopyOption.REPLACE_EXISTING);
                    }
                    zip.closeEntry();
                }
            }
        }
        this.getLogger().info("node_modules ready.");
    }

    private String resolveNode() throws Exception {
        String onPath;
        String configured = this.getConfig().getString("node-path", "");
        if (configured != null && !configured.isBlank()) {
            Path p = Path.of(configured, new String[0]).toAbsolutePath();
            if (Files.isExecutable(p) || Files.isRegularFile(p, new LinkOption[0])) {
                return p.toString();
            }
            this.getLogger().warning("Configured node-path does not exist: " + configured);
        }
        if ((onPath = this.probeNode("node")) != null) {
            return onPath;
        }
        Path bundled = this.findRuntimeNode();
        if (bundled != null) {
            return bundled.toString();
        }
        if (!this.getConfig().getBoolean("auto-download-node", true)) {
            return null;
        }
        this.getLogger().info("No Node runtime found, downloading Node " + this.getConfig().getString("node-version", "22.12.0") + "...");
        Path downloaded = this.downloadNode();
        return downloaded == null ? null : downloaded.toString();
    }

    private String probeNode(String command) {
        try {
            String version;
            Process p = new ProcessBuilder(command, "--version").redirectErrorStream(true).start();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8));){
                version = r.readLine();
            }
            if (p.waitFor(5L, TimeUnit.SECONDS) && p.exitValue() == 0 && version != null && version.startsWith("v")) {
                this.getLogger().info("Using Node on PATH: " + version);
                return command;
            }
        }
        catch (Exception exception) {
            // empty catch block
        }
        return null;
    }

    private Path findRuntimeNode() {
        Path path;
        block10: {
            if (!Files.isDirectory(this.runtimeDir, new LinkOption[0])) {
                return null;
            }
            boolean windows = System.getProperty("os.name").toLowerCase(Locale.ROOT).contains("win");
            Stream<Path> stream = Files.walk(this.runtimeDir, 5, new FileVisitOption[0]);
            try {
                Path node = stream.filter(x$0 -> Files.isRegularFile(x$0, new LinkOption[0])).filter(p -> windows ? p.getFileName().toString().equalsIgnoreCase("node.exe") : p.getFileName().toString().equals("node")).findFirst().orElse(null);
                if (node != null && !windows) {
                    node.toFile().setExecutable(true, false);
                }
                path = node;
                if (stream == null) break block10;
            }
            catch (Throwable throwable) {
                try {
                    if (stream != null) {
                        try {
                            stream.close();
                        }
                        catch (Throwable throwable2) {
                            throwable.addSuppressed(throwable2);
                        }
                    }
                    throw throwable;
                }
                catch (IOException e) {
                    return null;
                }
            }
            stream.close();
        }
        return path;
    }

    private Path downloadNode() {
        String version = this.getConfig().getString("node-version", "22.12.0");
        String os = this.osName();
        String arch = this.archName();
        boolean windows = os.equals("win");
        String ext = windows ? "zip" : "tar.gz";
        String base = "node-v" + version + "-" + os + "-" + arch;
        try {
            Files.createDirectories(this.runtimeDir, new FileAttribute[0]);
            Path archive = this.runtimeDir.resolve(base + "." + ext);
            URL url = URI.create("https://nodejs.org/dist/v" + version + "/" + base + "." + ext).toURL();
            this.getLogger().info("Downloading " + String.valueOf(url));
            this.download(url, archive);
            this.getLogger().info("Downloaded " + Files.size(archive) + " bytes, extracting...");
            if (windows) {
                this.unzip(archive, this.runtimeDir);
            } else {
                TarGz.extract(archive, this.runtimeDir);
            }
            Files.deleteIfExists(archive);
        }
        catch (Exception e) {
            this.getLogger().severe("Node download/extract failed: " + e.getClass().getSimpleName() + ": " + e.getMessage());
            return null;
        }
        Path node = this.findRuntimeNode();
        if (node == null) {
            this.getLogger().severe("Node archive extracted but no node binary was found in " + String.valueOf(this.runtimeDir));
        } else {
            this.getLogger().info("Node runtime ready: " + String.valueOf(node));
        }
        return node;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private void download(URL url, Path target) throws IOException {
        HttpURLConnection conn = (HttpURLConnection)url.openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(60000);
        conn.setRequestProperty("User-Agent", "MystroBot/1.0");
        try (InputStream in = conn.getInputStream();
             OutputStream out = Files.newOutputStream(target, new OpenOption[0]);){
            in.transferTo(out);
        }
        finally {
            conn.disconnect();
        }
    }

    private void unzip(Path archive, Path dest) throws IOException {
        try (ZipInputStream zip = new ZipInputStream(Files.newInputStream(archive, new OpenOption[0]));){
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                Path target = dest.resolve(entry.getName()).normalize();
                if (!target.startsWith(dest)) continue;
                if (entry.isDirectory()) {
                    Files.createDirectories(target, new FileAttribute[0]);
                } else {
                    Files.createDirectories(target.getParent(), new FileAttribute[0]);
                    Files.copy(zip, target, StandardCopyOption.REPLACE_EXISTING);
                }
                zip.closeEntry();
            }
        }
    }

    private String osName() {
        String os = System.getProperty("os.name").toLowerCase(Locale.ROOT);
        if (os.contains("win")) {
            return "win";
        }
        if (os.contains("mac") || os.contains("darwin")) {
            return "darwin";
        }
        return "linux";
    }

    private String archName() {
        String arch = System.getProperty("os.arch").toLowerCase(Locale.ROOT);
        if (arch.equals("aarch64") || arch.equals("arm64")) {
            return "arm64";
        }
        if (arch.startsWith("arm")) {
            return "armv7l";
        }
        return "x64";
    }

    private FileConfiguration config() {
        return this.getConfig();
    }
}
