import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:socket_io_client/socket_io_client.dart' as IO;
import 'package:geolocator/geolocator.dart';
import 'package:signature/signature.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Use 10.0.2.2 for Android Emulator -> Windows localhost:4000
// For physical Android phone over Wi-Fi, replace with your PC's LAN IP (e.g. http://localhost:4000)
const String baseServerUrl = String.fromEnvironment('SERVER_URL', defaultValue: 'http://10.0.2.2:4000');
const String apiBaseUrl = '$baseServerUrl/api';

void main() {
  runApp(const TmsDriverApp());
}

class TmsDriverApp extends StatelessWidget {
  const TmsDriverApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'TMS Driver',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: const Color(0xFF090D16),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFFF59E0B),
          secondary: Color(0xFF38BDF8),
        ),
      ),
      home: const DriverLoginScreen(),
    );
  }
}

class DriverLoginScreen extends StatefulWidget {
  const DriverLoginScreen({super.key});

  @override
  State<DriverLoginScreen> createState() => _DriverLoginScreenState();
}

class _DriverLoginScreenState extends State<DriverLoginScreen> {
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _loading = false;
  String? _error;

  Future<void> _login() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final res = await http.post(
        Uri.parse('$apiBaseUrl/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': _emailCtrl.text.trim(),
          'password': _passCtrl.text,
        }),
      );
      final data = jsonDecode(res.body);
      if (res.statusCode != 200) {
        throw Exception(data['error'] ?? 'Login failed');
      }

      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('token', data['token']);
      await prefs.setString('user', jsonEncode(data['user']));

      if (!mounted) return;
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => DriverDashboardScreen(
            token: data['token'],
            user: data['user'],
          ),
        ),
      );
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'DRIVER MOBILE TERMINAL',
                style: TextStyle(
                  color: Color(0xFFF59E0B),
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 1.5,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Sign In to Dispatch',
                style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 24),
              if (_error != null)
                Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(
                    color: Colors.red.shade900.withValues(alpha: 0.4),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.red.shade700),
                  ),
                  child: Text(_error!, style: const TextStyle(color: Colors.redAccent)),
                ),
              TextField(
                controller: _emailCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(
                  labelText: 'Driver Email',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _passCtrl,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Password',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton(
                onPressed: _loading ? null : _login,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFF59E0B),
                  foregroundColor: Colors.black,
                  padding: const EdgeInsets.symmetric(vertical: 16),
                ),
                child: Text(
                  _loading ? 'Connecting...' : 'Start Shift',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class DriverDashboardScreen extends StatefulWidget {
  final String token;
  final Map<String, dynamic> user;

  const DriverDashboardScreen({
    super.key,
    required this.token,
    required this.user,
  });

  @override
  State<DriverDashboardScreen> createState() => _DriverDashboardScreenState();
}

class _DriverDashboardScreenState extends State<DriverDashboardScreen> {
  late IO.Socket _socket;
  Timer? _gpsTimer;
  bool _socketConnected = false;
  bool _trackingActive = false;
  String _lastPingStatus = 'GPS idle';
  List<dynamic> _loads = [];
  bool _loadingLoads = true;

  @override
  void initState() {
    super.initState();
    _initSocket();
    _fetchLoads();
  }

  void _initSocket() {
    _socket = IO.io(
      baseServerUrl,
      IO.OptionBuilder().setTransports(['websocket']).disableAutoConnect().build(),
    );
    _socket.onConnect((_) {
      if (mounted) setState(() => _socketConnected = true);
    });
    _socket.onDisconnect((_) {
      if (mounted) setState(() => _socketConnected = false);
    });
    _socket.connect();
  }

  Future<void> _fetchLoads() async {
    setState(() => _loadingLoads = true);
    try {
      final res = await http.get(
        Uri.parse('$apiBaseUrl/operations/loads'),
        headers: {'Authorization': 'Bearer ${widget.token}'},
      );
      if (res.statusCode == 200) {
        setState(() => _loads = jsonDecode(res.body));
      }
    } finally {
      if (mounted) setState(() => _loadingLoads = false);
    }
  }

  Future<void> _sendGpsPing({bool simulate = false}) async {
    final driverId = widget.user['driverId'] ?? widget.user['id'];
    double lat = 28.6692;
    double lng = 77.4538;
    double speed = 55.0;

    if (!simulate) {
      try {
        LocationPermission perm = await Geolocator.checkPermission();
        if (perm == LocationPermission.denied) {
          perm = await Geolocator.requestPermission();
        }
        final pos = await Geolocator.getCurrentPosition();
        lat = pos.latitude;
        lng = pos.longitude;
        speed = (pos.speed * 2.23694).clamp(0, 120);
      } catch (_) {
        lat += (DateTime.now().second * 0.0002);
        lng += (DateTime.now().second * 0.0002);
      }
    } else {
      lat += (DateTime.now().second * 0.0003);
      lng += (DateTime.now().second * 0.0003);
    }

    final activeLoad = _loads.isNotEmpty ? _loads.first : null;

    _socket.emit('driver:location_ping', {
      'driverId': driverId,
      'loadId': activeLoad?['id'],
      'latitude': double.parse(lat.toStringAsFixed(6)),
      'longitude': double.parse(lng.toStringAsFixed(6)),
      'speed': speed.round(),
      'batteryPct': 92,
      'recordedAt': DateTime.now().toIso8601String(),
    });

    if (mounted) {
      setState(() {
        _lastPingStatus = 'Sent ${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
      });
    }
  }

  void _toggleLiveTracking() {
    if (_trackingActive) {
      _gpsTimer?.cancel();
      setState(() {
        _trackingActive = false;
        _lastPingStatus = 'Live tracking paused';
      });
    } else {
      _sendGpsPing();
      _gpsTimer = Timer.periodic(const Duration(seconds: 10), (_) => _sendGpsPing());
      setState(() => _trackingActive = true);
    }
  }

  Future<void> _updateLoadStatus(String loadId, String status) async {
    await http.patch(
      Uri.parse('$apiBaseUrl/operations/loads/$loadId/status'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.token}',
      },
      body: jsonEncode({'status': status}),
    );
    _fetchLoads();
  }

  @override
  void dispose() {
    _gpsTimer?.cancel();
    _socket.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Welcome, ${widget.user['fullName']}'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _fetchLoads),
          IconButton(
            icon: const Icon(Icons.logout),
            onPressed: () {
              Navigator.pushReplacement(
                context,
                MaterialPageRoute(builder: (_) => const DriverLoginScreen()),
              );
            },
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFF111827),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.white12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'GPS Telemetry Stream',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                    ),
                    Chip(
                      label: Text(_socketConnected ? 'LIVE SOCKET' : 'OFFLINE'),
                      backgroundColor: _socketConnected
                          ? Colors.green.shade900
                          : Colors.red.shade900,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(_lastPingStatus, style: const TextStyle(color: Colors.white70, fontSize: 12)),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: _toggleLiveTracking,
                        icon: Icon(_trackingActive ? Icons.stop : Icons.gps_fixed),
                        label: Text(_trackingActive ? 'Stop Stream' : 'Start 10s GPS'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: _trackingActive ? Colors.redAccent : const Color(0xFFF59E0B),
                          foregroundColor: Colors.black,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: () => _sendGpsPing(simulate: true),
                      child: const Text('Test Ping'),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const Text(
            'ASSIGNED LOADS',
            style: TextStyle(
              color: Color(0xFFF59E0B),
              fontWeight: FontWeight.bold,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 10),
          if (_loadingLoads)
            const Center(child: CircularProgressIndicator())
          else if (_loads.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'No loads assigned yet. Dispatch a load from the Web Portal.',
                style: TextStyle(color: Colors.white54),
              ),
            )
          else
            ..._loads.map((load) {
              final stops = (load['stops'] as List?) ?? [];
              final origin = stops.isNotEmpty ? '${stops.first['city']}, ${stops.first['state']}' : 'Origin';
              final dest = stops.length > 1 ? '${stops.last['city']}, ${stops.last['state']}' : 'Destination';

              return Card(
                color: const Color(0xFF111827),
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            load['loadNumber'],
                            style: const TextStyle(
                              color: Color(0xFFF59E0B),
                              fontWeight: FontWeight.bold,
                              fontSize: 18,
                            ),
                          ),
                          Chip(label: Text(load['status'])),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text('Route: $origin -> $dest'),
                      Text('Commodity: ${load['commodity']}'),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        children: [
                          ElevatedButton(
                            onPressed: () => _updateLoadStatus(load['id'], 'IN_TRANSIT'),
                            child: const Text('Start Transit'),
                          ),
                          ElevatedButton(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.green,
                              foregroundColor: Colors.white,
                            ),
                            onPressed: () async {
                              await Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => EpodCaptureScreen(
                                    token: widget.token,
                                    loadId: load['id'],
                                    loadNumber: load['loadNumber'],
                                    driverId: widget.user['driverId'] ?? widget.user['id'],
                                  ),
                                ),
                              );
                              _fetchLoads();
                            },
                            child: const Text('Capture ePOD'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}

class EpodCaptureScreen extends StatefulWidget {
  final String token;
  final String loadId;
  final String loadNumber;
  final String driverId;

  const EpodCaptureScreen({
    super.key,
    required this.token,
    required this.loadId,
    required this.loadNumber,
    required this.driverId,
  });

  @override
  State<EpodCaptureScreen> createState() => _EpodCaptureScreenState();
}

class _EpodCaptureScreenState extends State<EpodCaptureScreen> {
  final _recipientCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  final SignatureController _sigCtrl = SignatureController(
    penStrokeWidth: 3,
    penColor: Colors.black,
    exportBackgroundColor: Colors.white,
  );
  bool _submitting = false;

  Future<void> _submitEpod() async {
    if (_recipientCtrl.text.trim().isEmpty || _sigCtrl.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter recipient name and signature')),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      final Uint8List? pngBytes = await _sigCtrl.toPngBytes();
      final signatureDataUrl = pngBytes != null
          ? 'data:image/png;base64,${base64Encode(pngBytes)}'
          : 'signed';

      final res = await http.post(
        Uri.parse('$apiBaseUrl/operations/loads/${widget.loadId}/epod'),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ${widget.token}',
        },
        body: jsonEncode({
          'driverId': widget.driverId,
          'recipientName': _recipientCtrl.text.trim(),
          'signatureUrl': signatureDataUrl,
          'deliveryNotes': _notesCtrl.text.trim(),
          'signedAt': DateTime.now().toIso8601String(),
        }),
      );

      if (res.statusCode == 201 && mounted) {
        Navigator.pop(context);
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  void dispose() {
    _sigCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('ePOD - ${widget.loadNumber}')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _recipientCtrl,
              decoration: const InputDecoration(
                labelText: 'Receiver Full Name *',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notesCtrl,
              decoration: const InputDecoration(
                labelText: 'Delivery Notes (Optional)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            const Text('Receiver Signature *', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Container(
              height: 180,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Signature(controller: _sigCtrl, backgroundColor: Colors.white),
            ),
            TextButton(
              onPressed: () => _sigCtrl.clear(),
              child: const Text('Clear Signature'),
            ),
            const Spacer(),
            ElevatedButton(
              onPressed: _submitting ? null : _submitEpod,
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.green,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 16),
              ),
              child: Text(_submitting ? 'Uploading ePOD...' : 'Confirm Delivery & Submit ePOD'),
            ),
          ],
        ),
      ),
    );
  }
}

