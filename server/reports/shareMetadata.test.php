<?php

require dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'share-metadata.php';
require_once dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'share-card.php';
require_once dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'share-avatar.php';
require dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'share-cache.php';

function check($condition, $message) {
    if (!$condition) throw new RuntimeException($message);
}

$previousSecret = getenv('WORDPRESS_API_SECRET');
putenv('WORDPRESS_API_SECRET');
try {
    try {
        mw_share_fetch('/reports/7');
        check(false, 'Preview must not fall back to anonymous WordPress reads');
    } catch (RuntimeException $error) {
        check($error->getCode() === 503, 'Missing existing PHP secret fails explicitly before contacting WordPress');
    }
} finally {
    if ($previousSecret !== false) putenv('WORDPRESS_API_SECRET=' . $previousSecret);
}

function meta_value($html, $name) {
    $document = new DOMDocument();
    @$document->loadHTML('<?xml encoding="UTF-8">' . $html);
    $xpath = new DOMXPath($document);
    $matches = $xpath->query('//meta[@name="' . $name . '" or @property="' . $name . '"]');
    check($matches->length === 1, 'Expected one metadata tag: ' . $name);
    return $matches->item(0)->getAttribute('content');
}

$template = file_get_contents($argv[1] ?? dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'index.html');
$json = '{"ok":true,"found":true,"player":{"nickname":"Pol4ar24","totalReports":1,"reports":[]}}';
foreach ([$json, "\xEF\xBB\xBF" . $json] as $body) {
    $response = mw_share_response('/jugador/Pol4ar24', $template, static fn() => mw_share_decode_response($body, 200));
    check($response['status'] === 200, 'Accept WordPress JSON with or without a leading BOM');
    check(meta_value($response['html'], 'og:title') === 'Perfil de Pol4ar24', 'Render player identity without redundant site branding');
    check(str_contains(meta_value($response['html'], 'og:description'), '1 reporte registrado.'), 'Preserve the player summary');
}
foreach ([
    ["\xEF\xBB\xBF" . '{"code":"rest_no_route","data":{"status":404}}', 404, 503],
    ['{"ok":false,"error":"report_not_found"}', 404, 404],
    ['{"code":"rest_post_invalid_id"}', 404, 404],
    ['<html>Bad gateway</html>', 502, 502],
    ["\xEF\xBB\xBF" . 'invalid', 200, 502],
    ['null', 200, 502],
] as [$body, $upstreamStatus, $expectedStatus]) {
    $response = mw_share_response('/reporte/6816', $template, static fn() => mw_share_decode_response($body, $upstreamStatus));
    check($response['status'] === $expectedStatus, 'Distinguish missing endpoint from missing report and invalid JSON');
    check(meta_value($response['html'], 'robots') === 'noindex, nofollow', 'Do not index upstream errors');
}
$pluginPath = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'wordpress' . DIRECTORY_SEPARATOR . 'mostwanted-cpt-rest' . DIRECTORY_SEPARATOR . 'mostwanted-cpt-rest.php';
check(str_starts_with(file_get_contents($pluginPath), '<?php'), 'The plugin must not emit a BOM before REST JSON');
$report = [
    'id' => 42, 'nickname' => 'Player "Uno" & Dos',
    'reason' => '<b>Motivo</b> con "comillas" & detalles',
    'categories' => ['Exploit'], 'avatar1' => 'https://example.com/avatar.png',
    'evidence' => [
        ['url' => 'https://example.com/video.mp4', 'contentType' => 'video/mp4'],
        ['url' => 'https://example.com/evidence.png?x=1&y=2', 'contentType' => 'image/png'],
    ],
    'reporter' => ['id' => 'private-owner-id'], 'ip' => 'private-ip',
];
$calls = [];
$response = mw_share_response('/reporte/42', $template, static function ($endpoint) use (&$calls, $report) {
    $calls[] = $endpoint;
    return ['ok' => true, 'report' => $report];
});
check($response['status'] === 200 && $calls === ['/reports/42'], 'Fetch the requested report only');
$html = $response['html'];
check(meta_value($html, 'og:title') === 'Reporte #42 de Player "Uno" & Dos | Exploit', 'Report title includes the actual type without redundant branding');
check(str_contains(meta_value($html, 'og:description'), 'Motivo reportado: Motivo con "comillas" & detalles'), 'Report-specific plain text reason');
check(str_contains(meta_value($html, 'description'), 'Exploit'), 'Include reported categories');
check(meta_value($html, 'og:url') === MW_SHARE_ORIGIN . '/reporte/42', 'Report-specific URL');
check(str_starts_with(meta_value($html, 'og:image'), MW_SHARE_ORIGIN . '/share-image.php?path=%2Freporte%2F42&v='), 'Link to a data-driven report card');
check(meta_value($html, 'twitter:image') === meta_value($html, 'og:image'), 'Matching Twitter image');
check(meta_value($html, 'twitter:title') === meta_value($html, 'og:title'), 'Matching Twitter title');
check(str_contains(meta_value($html, 'description'), '2 evidencias adjuntas.'), 'Report preview includes real evidence count');
check(!str_contains($html, 'private-owner-id') && !str_contains($html, 'private-ip'), 'Never embed private data');
check(substr_count($html, 'id="discord:component-embed"') === 1, 'Provide one route-specific Discord component payload');
check(meta_value($html, 'og:image:width') === '1200' && (int) meta_value($html, 'og:image:height') >= 630
    && meta_value($html, 'og:image:type') === 'image/png', 'Declare actual PNG dimensions');
check(str_contains($html, '<div id="root"><main><h1>') && str_contains($html, '<script type="module"'), 'Preserve the application shell with visible initial content');
check(substr_count($html, '<h1>') === 1, 'Provide exactly one H1 in initial HTML');
$dom = new DOMDocument();
@$dom->loadHTML('<?xml encoding="UTF-8">' . $html);
$schemaNode = (new DOMXPath($dom))->query('//script[@type="application/ld+json"]')->item(0);
$schema = json_decode($schemaNode->textContent, true, 512, JSON_THROW_ON_ERROR);
check($schema['url'] === MW_SHARE_ORIGIN . '/reporte/42' && $schema['@type'] === 'WebPage', 'Structured data matches the actual route');
check(substr_count($html, 'rel="canonical"') === 1 && str_contains($html, 'href="' . MW_SHARE_ORIGIN . '/reporte/42"'), 'Replace the canonical');
check(substr_count($html, '<title>') === 1, 'Replace the document title');
$normalized = mw_share_metadata('/reporte/00042/', static fn() => ['ok' => true, 'report' => $report]);
check($normalized['url'] === MW_SHARE_ORIGIN . '/reporte/42', 'Normalize leading zeros and trailing slash');

$player = ['nickname' => 'Jugador con espacios', 'totalReports' => 3, 'avatar1' => 'https://example.com/profile.jpg', 'crews' => [['name' => 'Crew Uno']],
    'reports' => [
        ['id' => 1, 'createdAt' => '2025-01-01', 'reason' => 'Motivo antiguo'],
        ['id' => 42, 'createdAt' => '2026-10-27', 'reason' => 'Expulsa y crashea a otros jugadores segun el reporte.',
            'categories' => ['MODDER'], 'evidence' => [['url' => 'https://example.com/a.png']],
            'communityVerification' => ['up' => 2, 'down' => 1]],
    ]];
check(mw_share_ai_text(['stale' => false, 'summaryVersion' => 6, 'text' => 'Datos de Social Club e historial de sc-cache.']) === 'Datos de servicio de datos e historial de servicio de datos.', 'Shared summaries omit data provider attribution without dropping the analysis');
foreach (['/jugador/Jugador%20con%20espacios', '/usuario/Jugador%20con%20espacios/'] as $path) {
    $response = mw_share_response($path, $template, static function ($endpoint) use ($player) {
        check($endpoint === '/players/lookup?nickname=Jugador%20con%20espacios&with_reports=1&reports_limit=5', 'Request recent reports for the exact player identity');
        return ['ok' => true, 'found' => true, 'player' => $player];
    });
    check($response['status'] === 200, 'Player response succeeds');
    check(meta_value($response['html'], 'og:title') === 'Perfil de Jugador con espacios | MODDER', 'Player title includes latest report types without redundant branding');
    check(meta_value($response['html'], 'og:url') === MW_SHARE_ORIGIN . '/jugador/Jugador%20con%20espacios', 'Canonical player route including legacy alias');
    check(meta_value($response['html'], 'og:type') === 'profile', 'Profile type');
    $description = html_entity_decode(strip_tags($response['html']), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    check(meta_value($response['html'], 'og:description') === $player['reports'][1]['reason'], 'Fallback uses the complete reason without labels or supplementary fields');
    check(str_contains($description, 'Expulsa y crashea') && !str_contains(meta_value($response['html'], 'description'), 'Motivo antiguo'), 'Summarize the most recent report, not just labels');
    check(strpos($response['html'], 'Reporte #42') < strpos($response['html'], 'Reporte #1<'), 'List latest reports newest first');
    check(str_starts_with(meta_value($response['html'], 'og:image'), MW_SHARE_ORIGIN . '/share-image.php?path=%2Fjugador%2F'), 'Generate a player-specific image');
}
$response = mw_share_response('/jugador/123', $template, static function ($endpoint) use ($player) {
    check($endpoint === '/players/lookup?rid=123&with_reports=1&reports_limit=5', 'Numeric player route uses RID');
    return ['ok' => true, 'found' => true, 'player' => $player];
});
check($response['status'] === 200, 'RID lookup succeeds');

foreach ([
    ['/reporte/42', static fn() => ['ok' => true, 'report' => ['id' => 99]], 502],
    ['/reporte/42', static fn() => ['ok' => false], 502],
    ['/reporte/42', static function () { throw new RuntimeException('WordPress unavailable', 502); }, 502],
    ['/reporte/42', static function () { throw new RuntimeException('Not found', 404); }, 404],
    ['/jugador/Missing', static function ($endpoint) {
        if (str_starts_with($endpoint, '/social-cache/')) throw new RuntimeException('Social Club player not found.', 404);
        return ['ok' => true, 'found' => false];
    }, 404],
    ['/jugador/Missing', static fn() => ['ok' => true, 'found' => true, 'player' => null], 502],
    ['/jugador/Missing', static fn() => ['ok' => true, 'found' => true, 'player' => ['nickname' => 'Missing']], 502],
    ['/reporte/0', static function () { throw new LogicException('Invalid ID must not fetch'); }, 404],
    ['/jugador/%ZZ', static function () { throw new LogicException('Invalid URL must not fetch'); }, 400],
    ['/jugador/%E0', static function () { throw new LogicException('Invalid UTF-8 must not fetch'); }, 400],
    ['/jugador/%2F', static function () { throw new LogicException('Invalid URL must not fetch'); }, 400],
    ['/perfil', static function () { throw new LogicException('Private profile must not fetch'); }, 404],
] as [$path, $fetch, $status]) {
    $response = mw_share_response($path, $template, $fetch);
    check($response['status'] === $status, 'Explicit failure status for ' . $path);
    check(meta_value($response['html'], 'robots') === 'noindex, nofollow', 'Do not index errors');
    check(!str_contains($response['html'], 'Ver reporte y votar'), 'No invented report details on failure');
}

$metadata = mw_share_metadata('/reporte/42', static fn() => ['ok' => true, 'report' => [
    'id' => 42, 'nickname' => '"><script>alert("x")</script>',
    'reason' => str_repeat('Texto largo ', 100),
    'avatar1' => 'javascript:alert(1)', 'avatar2' => 'data:image/png;base64,abc',
]]);
$html = mw_share_html($template, $metadata);
check(!str_contains($html, '<script>alert'), 'Escape untrusted HTML');
check(str_contains(meta_value($html, 'description'), trim(str_repeat('Texto largo ', 100))), 'Preserve the complete reason without truncation');
check($metadata['imageHeight'] === 675 && mw_share_card_layout($metadata['card'])['height'] > 675, 'Fit the complete long report canvas into a landscape image');
$longLayout = mw_share_card_layout($metadata['card']);
$landscapeSize = getimagesizefromstring(mw_share_card_png($metadata['card']));
check($landscapeSize[0] === 1200 && $landscapeSize[1] === 675
    && $landscapeSize[0] * 9 === $landscapeSize[1] * 16, 'Actual PNG is exactly horizontal 16:9 even for long content');
check(!str_contains(json_encode($longLayout), '...') && str_contains(json_encode($longLayout), trim(str_repeat('Texto largo ', 100))),
    'Layout retains the entire report text without ellipses');
check(str_starts_with(meta_value($html, 'og:image'), MW_SHARE_ORIGIN . '/share-image.php?'), 'Generate a data card even without an avatar');
$playerMetadata = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $player]);
check(str_contains($playerMetadata['card']['reason'], 'Crews: Crew Uno'), 'Image contains registered profile details');
check(str_contains($playerMetadata['card']['context'], '#42'), 'Image identifies the report summarized');
$socialOnlyCalls = [];
$socialOnlyMetadata = mw_share_metadata('/jugador/IlIlIlllIlIllIlx', static function ($endpoint) use (&$socialOnlyCalls) {
    $socialOnlyCalls[] = $endpoint;
    if (str_starts_with($endpoint, '/players/lookup?')) return ['ok' => true, 'found' => false, 'player' => null];
    if ($endpoint === '/social-cache/n/IlIlIlllIlIllIlx') {
        return ['ok' => true, 'id' => '123456789', 'name' => 'IlIlIlllIlIllIlx'];
    }
    if ($endpoint === '/social-cache/r/123456789') {
        return ['ok' => true, 'names' => [
            ['name' => 'Nombre actual', 'time' => 200],
            ['name' => 'Nombre anterior', 'time' => 100],
        ]];
    }
    if (str_starts_with($endpoint, '/external/socialclub/players?')) return ['ok' => true, 'accounts' => []];
    if (str_starts_with($endpoint, '/external/socialclub/career?')) return ['ok' => true, 'hasCareer' => false, 'rows' => []];
    throw new RuntimeException('Unexpected preview lookup: ' . $endpoint, 502);
});
check($socialOnlyCalls === [
    '/players/lookup?nickname=IlIlIlllIlIllIlx&with_reports=1&reports_limit=5',
    '/social-cache/n/IlIlIlllIlIllIlx',
    '/social-cache/r/123456789',
    '/external/socialclub/players?name=IlIlIlllIlIllIlx&crewForRid=123456789',
    '/external/socialclub/career?rid=123456789&platform=pc&section=overview',
    '/external/socialclub/career?rid=123456789&platform=pcalt&section=overview',
], 'Resolve a reportless player using Social Club data');
check($socialOnlyMetadata['card']['name'] === 'IlIlIlllIlIllIlx' && $socialOnlyMetadata['card']['rid'] === '123456789'
    && $socialOnlyMetadata['card']['reason'] === 'Otros nombres: Nombre actual, Nombre anterior',
    'Build the reportless card from the Social Club RID and name history');
check($socialOnlyMetadata['card']['risk'] === 'neutral' && $socialOnlyMetadata['card']['context'] === 'Sin reportes publicados'
    && $socialOnlyMetadata['card']['notice'] === 'Sin reportes publicados.'
    && $socialOnlyMetadata['reportUrl'] === null,
    'Do not invent reports or a risk rating for a Social Club-only profile');
check($socialOnlyMetadata['card']['avatars'] === [
    'https://prod.cloud.rockstargames.com/members/sc/6266/123456789/publish/gta5/mpchars/0.png',
    'https://prod.cloud.rockstargames.com/members/sc/6266/123456789/publish/gta5/mpchars/1.png',
], 'Use the official player avatars identified by RID');
check(str_starts_with($socialOnlyMetadata['image'], MW_SHARE_ORIGIN . '/share-image.php?path=%2Fjugador%2F')
    && str_contains($socialOnlyMetadata['description'], 'Sin reportes publicados.'),
    'Generate a shareable image and clarify the lack of reports');
$socialOnlyPng = mw_share_card_png($socialOnlyMetadata['card'], static fn() => imagecreatetruecolor(1, 1));
check(getimagesizefromstring($socialOnlyPng)['mime'] === 'image/png', 'Render a PNG for a Social Club-only profile');
$crewPayload = ['ok' => true, 'accounts' => [
    ['rid' => '999', 'crew' => ['id' => '7', 'name' => 'Wrong crew']],
    ['rid' => '123456789', 'crew' => ['id' => '77691100', 'name' => 'Vigilante Aces', 'tag' => 'aces']],
], 'crewDetails' => ['status' => 'ready', 'data' => [
    'crewMotto' => 'One Crew... One Family... One Heart... FOREVER ACES !!',
    'memberCount' => 62, 'division' => '51-100', 'crewType' => 'rebels', 'isPrivate' => true,
    'createdAt' => '0001-01-01T00:00:00.000Z', 'privateNotes' => 'do not expose',
]]];
$crewFetch = static function ($endpoint) use ($crewPayload) {
    if (str_starts_with($endpoint, '/external/socialclub/career?')) return ['ok' => true, 'hasCareer' => false, 'rows' => []];
    if (str_starts_with($endpoint, '/players/lookup?')) return ['ok' => true, 'found' => true, 'player' => [
        'nickname' => 'Boody9z', 'rid' => '123456789', 'reports' => [], 'totalReports' => 0, 'crews' => [['name' => 'Historical crew']],
    ]];
    check($endpoint === '/external/socialclub/players?name=Boody9z&crewForRid=123456789', 'Read the existing internal crew proxy with exact RID');
    return $crewPayload;
};
$crewMetadata = mw_share_metadata('/jugador/Boody9z', $crewFetch);
$crewCard = $crewMetadata['card'];
$careerRows = static fn($values) => array_map(static fn($key, $value) => ['key' => $key, 'value' => $value], array_keys($values), array_values($values));
$careerOverview = $careerRows([
    'Rank' => '397', 'RP' => '12.3M', 'TOTAL_PLAYING_TIME' => '450:05:34', 'BANK_BALANCE' => '$63.5M',
    'MPPLY_TOTAL_RACES_WON' => '24', 'MPPLY_TOTAL_RACES_LOST' => '263',
    'MPPLY_TOTAL_DEATHMATCH_WON' => '7', 'MPPLY_TOTAL_DEATHMATCH_LOST' => '9',
    'MPPLY_DARTS_TOTAL_WINS' => '5', 'MPPLY_DARTS_TOTAL_MATCHES' => '3',
    'MPPLY_GOLF_WINS' => '0', 'MPPLY_GOLF_LOSSES' => '0',
]);
$careerStats = $careerRows(['MPPLY_KILL_DEATH_RATIO' => '0.90', 'MPPLY_KILLS_PLAYERS' => '342', 'MPPLY_DEATHS_PLAYER' => '380', 'KILLS_PLAYERS' => '9999']);
$careerCalls = [];
$enrichedMetadata = mw_share_metadata('/jugador/Militan___', static function ($endpoint) use ($careerOverview, $careerStats, &$careerCalls) {
    if (str_starts_with($endpoint, '/players/lookup?')) return ['ok' => true, 'found' => true, 'player' => [
        'nickname' => 'Militan___', 'rid' => '119754021', 'totalReports' => 0, 'reports' => [],
        'nameHistory' => [['name' => 'Militan___', 'time' => 1748400974], ['name' => 'Another name', 'time' => 1748400975]],
    ]];
    if (str_starts_with($endpoint, '/external/socialclub/players?')) return ['ok' => true, 'accounts' => []];
    parse_str(parse_url($endpoint, PHP_URL_QUERY), $query);
    check($query['rid'] === '119754021' && $query['platform'] === 'pc', 'Fetch statistics for the exact RID on the default platform');
    $careerCalls[] = $query['section'];
    return ['ok' => true, 'hasCareer' => true, 'rows' => $query['section'] === 'overview' ? $careerOverview : $careerStats];
});
$research = $enrichedMetadata['card']['research'];
check($careerCalls === ['overview', 'stats'] && $research['platform'] === 'PC Legacy', 'Only fetch the two relevant sections; never invoke AI');
check(array_column($research['metrics'], 'value') === ['397', '450 h 05 m', '0,90'], 'Localize the actual rank, duration and player K/D');
check($research['metrics'][2]['note'] === '342 bajas / 380 muertes', 'Keep player-vs-player deaths separate from unrelated kills');
check(array_column($research['competitive'], 'value') === ['8,4%', '43,8%']
    && $research['competitive'][0]['total'] === 287.0, 'Rates retain their denominators and exclude inconsistent or unplayed activities');
check(!str_contains(json_encode($research), '63.5'), 'Do not publish money');
$enrichedLayout = mw_share_card_layout($enrichedMetadata['card']);
check(!str_contains(implode("\n", array_column($enrichedLayout['blocks'], 'text')), 'Nombre observado')
    && !str_contains(implode("\n", array_column($enrichedLayout['blocks'], 'text')), '28/05/2025'), 'Do not show the name observation label or date in the shared image');
check(count($enrichedLayout['panels']) === 5 && $enrichedLayout['height'] <= 900, 'Show available metrics and results without an unbounded canvas');
$panelImage = imagecreatefromstring(mw_share_card_png($enrichedMetadata['card']));
foreach ($enrichedLayout['panels'] as $panel) {
    check((imagecolorat($panelImage, $panel['x'] + 5, $panel['y'] + 5) & 0xFFFFFF) === 0x0F1317, 'Actually render each selected information panel');
    foreach ($enrichedLayout['blocks'] as $block) {
        if (!isset($block['x']) || $block['y'] < $panel['y'] || $block['y'] >= $panel['y'] + $panel['height']) continue;
        if ($block['x'] < $panel['x'] || $block['x'] >= $panel['x'] + $panel['width']) continue;
        $lines = mw_share_card_lines($block['text'], $block['width'], $block['scale']);
        $bottom = $block['y'] + ((count($lines) - 1) * 19 + imagefontheight(5)) * $block['scale'];
        check($block['x'] + $block['width'] <= $panel['x'] + $panel['width'] - 16
            && $bottom <= $panel['y'] + $panel['height'] - ($panel['rate'] !== null ? 12 : 0), 'Panel text stays inside its box and above its progress bar');
    }
}
imagedestroy($panelImage);
$priorityCard = $enrichedMetadata['card'];
$priorityCard['hex'] = 'Las denuncias describen expulsiones. No confirma el uso de mods.';
$priorityCard['reason'] = str_repeat('A secondary archived name. ', 200);
$priority = mw_share_card_profile_sections($priorityCard, 218, 420);
$priorityText = implode("\n", array_column($priority['blocks'], 'text'));
check(str_contains($priorityText, $priorityCard['hex']) && !str_contains($priorityText, 'RANGO')
    && !str_contains($priorityText, 'archived name') && $priority['y'] <= 420, 'Preserve HEX and its caution before omitting lower-priority whole sections');
$partialLog = tempnam(sys_get_temp_dir(), 'mw-career-');
$previousLog = ini_set('error_log', $partialLog);
try {
    $partial = mw_share_player_research('119754021', static function ($endpoint) use ($careerOverview) {
        if (str_contains($endpoint, 'section=stats')) throw new RuntimeException('Stats offline', 502);
        return ['ok' => true, 'hasCareer' => true, 'rows' => $careerOverview];
    });
    check(count($partial['metrics']) === 2 && count($partial['competitive']) === 2
        && str_contains(file_get_contents($partialLog), '[share-research]'), 'An optional section failure is logged and preserves the available overview without invented K/D');
} finally {
    ini_set('error_log', $previousLog);
    unlink($partialLog);
}
$fallback = mw_share_player_research('119754021', static function ($endpoint) use ($careerRows) {
    if (str_contains($endpoint, 'platform=pc&')) return ['ok' => true, 'hasCareer' => false, 'rows' => []];
    return ['ok' => true, 'hasCareer' => true, 'rows' => str_contains($endpoint, 'section=overview')
        ? $careerRows(['Rank' => '136', 'TOTAL_PLAYING_TIME' => '475:30:42', 'MPPLY_TOTAL_RACES_WON' => '1.2K', 'MPPLY_TOTAL_RACES_LOST' => '300'])
        : []];
});
check($fallback['platform'] === 'PC Enhanced' && $fallback['metrics'][0]['value'] === '136'
    && $fallback['competitive'][0]['value'] === '~80,0%', 'Fallback keeps platforms separate and qualifies rates derived from abbreviated counters');
check(mw_share_player_research('invalid', static fn() => throw new LogicException('Invalid RID must not fetch')) === null, 'Never request research for an invalid identity');
check(mw_share_stat_duration('450:99:00') === null && mw_share_stat_number('$63.5M') === null, 'Invalid clocks and monetary values are not charted as statistics');
check($crewCard['crew']['name'] === 'Vigilante Aces' && $crewCard['crew']['tag'] === 'aces'
    && $crewCard['crew']['memberCount'] === 62 && $crewCard['crew']['createdAt'] === '', 'Keep exact crew details and omit the upstream placeholder date');
check(!str_contains(json_encode($crewCard), 'do not expose'), 'Only include permitted public crew fields');
check(str_contains($crewCard['reason'], 'Historical crew'), 'Preserve reported affiliations alongside the current crew');
$crewLayout = mw_share_card_layout($crewCard);
$crewText = implode("\n", array_merge(array_column($crewLayout['blocks'], 'text'), array_column($crewLayout['crewFacts'], 'text')));
foreach (['Vigilante Aces [ACES]', 'FOREVER ACES', '62 integrantes', 'Division 51-100', 'Rebeldes', 'Privada'] as $detail) {
    check(str_contains($crewText, $detail), 'Render relevant crew detail: ' . $detail);
}
check(!str_contains($crewText, 'Crew informada por Social Club') && !str_contains($crewText, '0001-01-01'), 'No redundant crew source or invalid date');
check(array_column($crewLayout['crewFacts'], 'icon') === ['members', 'division', 'type', 'lock'], 'Use the corresponding icon for each available crew fact');
check(!str_contains($socialOnlyMetadata['description'], 'Social Club')
    && !str_contains($socialOnlyMetadata['card']['notice'], 'Social Club'), 'Shared copy does not disclose the external source');
$identityLayout = mw_share_card_layout($socialOnlyMetadata['card']);
$nameBlock = $identityLayout['blocks'][1];
$ridBlock = $identityLayout['blocks'][2];
$nameLineCount = count(mw_share_card_lines($nameBlock['text'], $nameBlock['width'], $nameBlock['scale']));
$nameBottom = $nameBlock['y'] + (($nameLineCount - 1) * 19 + imagefontheight(5)) * $nameBlock['scale'];
check($ridBlock['text'] === 'RID: 123456789' && $ridBlock['scale'] === 1 && $ridBlock['color'] === 'muted'
    && $ridBlock['y'] - $nameBottom === 8, 'RID is small, gray, and directly below the name with an eight-pixel gap');
$crewPng = mw_share_card_canvas_png($crewCard, static function ($url, $kind) {
    check($kind === 'crew' && str_contains($url, '/77691100/publish/emblem/'), 'Load the emblem from the verified crew ID');
    $photo = imagecreatetruecolor(20, 20);
    imagefill($photo, 0, 0, imagecolorallocate($photo, 200, 100, 50));
    return $photo;
});
$crewImage = imagecreatefromstring($crewPng);
$emblemSlot = $crewLayout['crewEmblems'][0];
check((imagecolorat($crewImage, $emblemSlot['x'] + 40, $emblemSlot['y'] + 40) & 0xFFFFFF) === 0xC86432, 'Crew emblem appears in the generated card');
check((imagecolorat($crewImage, $emblemSlot['x'] + 96, $emblemSlot['y'] + 52) & 0xFFFFFF) === 0xC86432
    && (imagecolorat($crewImage, $emblemSlot['x'] + 52, $emblemSlot['y'] + 96) & 0xFFFFFF) === 0xC86432,
    'The enlarged crew emblem occupies more than the previous 80-pixel box in both directions');
foreach ($crewLayout['blocks'] as $block) {
    if (!isset($block['x'])) continue;
    check($block['x'] >= $emblemSlot['x'] + $emblemSlot['width'] + 24
        && $block['x'] + $block['width'] <= 1145, 'Crew text respects the enlarged emblem and the right content edge');
}
foreach ($crewLayout['crewFacts'] as $fact) {
    $visiblePixels = 0;
    for ($dy = 0; $dy <= 18; $dy++) {
        for ($dx = 0; $dx <= 18; $dx++) {
            if ((imagecolorat($crewImage, $fact['x'] + $dx, $fact['y'] + $dy) & 0xFFFFFF) === 0xAAB9CC) $visiblePixels++;
        }
    }
    check($visiblePixels >= 10, 'Crew fact icons are actually drawn in the PNG');
}
imagedestroy($crewImage);
$changedCrewPayload = $crewPayload;
$changedCrewPayload['crewDetails']['data']['crewMotto'] = 'Updated motto';
$changedCrew = mw_share_metadata('/jugador/Boody9z', static function ($endpoint) use ($crewFetch, $changedCrewPayload) {
    return str_starts_with($endpoint, '/external/') ? $changedCrewPayload : $crewFetch($endpoint);
});
check($changedCrew['image'] !== $crewMetadata['image'], 'Crew changes invalidate the share-image revision');
check(mw_share_player_crew('Boody9z', '444', static fn() => $crewPayload) === null, 'Never associate crews by name or a different RID');
$minimalCrew = mw_share_player_crew('Boody9z', '123', static fn() => [
    'ok' => true, 'accounts' => [['rid' => '123', 'crew' => ['id' => '7', 'name' => 'Minimal crew']]],
    'crewDetails' => ['status' => 'ready', 'data' => []],
]);
check($minimalCrew['memberCount'] === null && $minimalCrew['privacy'] === '' && $minimalCrew['motto'] === '',
    'Missing crew fields stay absent, never zero members or invented privacy');
$longCrewCard = $crewCard;
$longCrewCard['crew']['motto'] = str_repeat('A long complete crew motto. ', 30);
$longCrewCard['evidenceImages'] = ['https://i.ibb.co/example/crew-evidence.png'];
$longCrewLayout = mw_share_card_layout($longCrewCard);
$lastCrewBlock = end($longCrewLayout['blocks']);
check($longCrewLayout['evidence'][0]['y'] > $lastCrewBlock['y']
    + count(mw_share_card_lines($lastCrewBlock['text'], $lastCrewBlock['width'], $lastCrewBlock['scale'])) * 19 * $lastCrewBlock['scale'],
    'Evidence remains below the full crew text even with a long motto');
$socialCrew = mw_share_metadata('/jugador/Boody9z', static function ($endpoint) use ($crewPayload) {
    if (str_starts_with($endpoint, '/players/lookup?')) return ['ok' => true, 'found' => false];
    if (str_starts_with($endpoint, '/social-cache/n/')) return ['ok' => true, 'id' => '123456789', 'name' => 'Boody9z'];
    if (str_starts_with($endpoint, '/social-cache/r/')) return ['ok' => true, 'names' => [['name' => 'Boody9z', 'time' => 200]]];
    return $crewPayload;
});
check($socialCrew['card']['crew']['id'] === '77691100' && $socialCrew['card']['risk'] === 'neutral'
    && str_contains($socialCrew['card']['notice'], 'Sin reportes publicados.'), 'Reportless players include verified crew data without invented reports or risk');
$crewFailureLog = tempnam(sys_get_temp_dir(), 'mw-crew-');
$previousCrewLog = ini_set('error_log', $crewFailureLog);
try {
    $failedCrew = mw_share_metadata('/jugador/Boody9z', static function ($endpoint) use ($crewFetch) {
        if (str_starts_with($endpoint, '/external/')) throw new RuntimeException('Crew service unavailable', 502);
        return $crewFetch($endpoint);
    });
    check($failedCrew['card']['crew'] === null && str_contains($failedCrew['card']['reason'], 'Historical crew'), 'Crew failures retain known profile information');
    check(str_contains(file_get_contents($crewFailureLog), '[share-crew]'), 'Log optional crew failures explicitly');
} finally {
    ini_set('error_log', $previousCrewLog);
    unlink($crewFailureLog);
}
$ridOnlyMetadata = mw_share_metadata('/jugador/123456789', static function ($endpoint) {
    if (str_starts_with($endpoint, '/players/lookup?')) return ['ok' => true, 'found' => false, 'player' => null];
    if ($endpoint === '/social-cache/r/123456789') {
        return ['ok' => true, 'names' => [['name' => 'Jugador por RID', 'time' => 200]]];
    }
    throw new RuntimeException('Unexpected RID-only lookup: ' . $endpoint, 502);
});
check($ridOnlyMetadata['card']['name'] === 'Jugador por RID' && $ridOnlyMetadata['card']['rid'] === '123456789'
    && $ridOnlyMetadata['card']['reason'] === '',
    'Resolve reportless numeric player links directly by RID');
$png = mw_share_card_png($playerMetadata['card']);
$dimensions = getimagesizefromstring($png);
check($dimensions[0] === 1200 && $dimensions[1] === $playerMetadata['imageHeight'] && $dimensions[1] >= 630
    && $dimensions['mime'] === 'image/png', 'Render a PNG with the declared full-content dimensions');
check($playerMetadata['imageHeight'] === mw_share_card_layout($playerMetadata['card'])['height']
    && !empty($playerMetadata['card']['responsive']), 'Use the full responsive layout dimensions for player images');
$changedPlayer = $player;
$changedPlayer['crews'] = [['name' => 'Crew corregida']];
$changed = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $changedPlayer]);
check($changed['image'] !== $playerMetadata['image'], 'Change the image URL when public data changes');
check(mw_share_card_png($changed['card']) !== $png, 'Image pixels reflect the changed report');
$withAi = $player;
$withAi['aiSummary'] = ['text' => '**Resumen guardado**: patrones registrados en varios reportes; no implica culpabilidad.',
    'reportCount' => 3, 'stale' => false, 'summaryVersion' => 6, 'updatedAt' => '2026-10-27T18:00:00Z'];
$aiCalls = 0;
$aiMetadata = mw_share_metadata('/jugador/Test', static function ($endpoint) use ($withAi, &$aiCalls) {
    $aiCalls++;
    check(str_starts_with($endpoint, '/players/lookup?'), 'Previews only read player metadata, never call AI');
    return ['ok' => true, 'found' => true, 'player' => $withAi];
});
check($aiCalls === 1 && str_starts_with($aiMetadata['description'], 'Resumen guardado: patrones'), 'Lead metadata with saved AI text, not counters or labels');
check(!str_contains($aiMetadata['description'], '**'), 'Convert saved Markdown to plain metadata text');
check($aiMetadata['description'] === mw_share_ai_text($withAi['aiSummary']), 'Profile description is exactly the complete saved AI summary without counters, labels or crews');
$oldAi = $withAi;
unset($oldAi['aiSummary']['summaryVersion']);
$oldAiMetadata = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $oldAi]);
check(!str_contains($oldAiMetadata['description'], 'Resumen guardado') && $oldAiMetadata['card']['hex'] === '', 'Do not publish old-policy summaries even if an older WordPress marks them current');
foreach ([$aiMetadata, $playerMetadata, $normalized] as $entry) {
    $componentJson = mw_share_discord_json($entry);
    check(strlen($componentJson) <= 3000, 'Discord component payload respects the actual serialized byte limit');
    $component = json_decode($componentJson, true, 512, JSON_THROW_ON_ERROR);
    check(array_keys($component) === ['component'] && $component['component']['type'] === 17, 'Use one parent container as required by Discord');
    $children = $component['component']['components'];
    check($children[0]['type'] === 10 && str_contains($children[0]['content'], '## '), 'Provide a readable Discord heading and description');
    check($children[1]['type'] === 12 && $children[1]['items'][0]['media']['url'] === $entry['image'], 'Reuse the real data-driven preview image');
    check($children[2]['type'] === 14 && $children[2]['divider'] === true, 'Separate the content and action buttons');
    check(str_contains($children[0]['content'], $entry['type'] === 'article' ? '**Infracciones reportadas**' : '### Resumen del jugador'),
        'Use intentional Discord Markdown section hierarchy');
    $actions = end($children);
    check($actions['type'] === 1 && count($actions['components']) === 3, 'Provide three appropriate link actions');
    foreach ($actions['components'] as $button) {
        check(array_keys($button) === ['type', 'style', 'url', 'label'] && $button['type'] === 2 && $button['style'] === 5,
            'Use only permitted link button fields, never interactive vote callbacks');
    }
    check(array_column($actions['components'], 'label') === ['Aportar información', 'Votar reporte', 'Ver información del jugador'], 'Use the requested button labels and order');
    check($actions['components'][0]['url'] === MW_SHARE_ORIGIN . '/denunciar', 'Contribute opens the reporting form');
    check($actions['components'][1]['url'] === $entry['reportUrl'], 'Voting opens the actual report rather than casting a vote automatically');
    check($actions['components'][2]['url'] === $entry['playerUrl'], 'Player information opens the matching profile');
}
$discordHtml = mw_share_html($template, $aiMetadata);
$discordDom = new DOMDocument();
@$discordDom->loadHTML('<?xml encoding="UTF-8">' . preg_replace('/^\xEF\xBB\xBF/', '', $discordHtml));
$discordNode = (new DOMXPath($discordDom))->query('//head/script[@id="discord:component-embed"]')->item(0);
check($discordNode !== null && $discordNode->getAttribute('type') === 'application/json', 'Server-render component JSON in the HTML head');
check(json_decode($discordNode->textContent, true, 512, JSON_THROW_ON_ERROR)['component']['components'][0]['content']
    === json_decode(mw_share_discord_json($aiMetadata), true)['component']['components'][0]['content'], 'Keep valid JSON through HTML serialization');
$unsafeDiscord = $aiMetadata;
$unsafeDiscord['description'] = '</script><script>alert("x")</script> **not formatting**';
$safeDiscordJson = mw_share_discord_json($unsafeDiscord);
check(!str_contains($safeDiscordJson, '</script>') && str_contains(json_decode($safeDiscordJson, true)['component']['components'][0]['content'], '\\*\\*not formatting\\*\\*'),
    'Escape HTML closing tags and untrusted Discord Markdown');
$sizeCase = $aiMetadata;
$foundExactLimit = false;
for ($length = 1900; $length <= 3000; $length++) {
    $sizeCase['description'] = str_repeat('a', $length);
    $jsonAtLimit = mw_share_discord_json($sizeCase);
    if (strlen($jsonAtLimit ?? '') === 3000) {
        $foundExactLimit = true;
        check(str_contains(json_decode($jsonAtLimit, true)['component']['components'][0]['content'], $sizeCase['description']),
            'Accept the exact 3000-byte limit without truncating the summary');
        break;
    }
}
check($foundExactLimit, 'Exercise Discord byte threshold exactly');
$oversized = $aiMetadata;
$oversized['description'] = str_repeat('Resumen completo con caracteres españoles. ', 120);
$discordLog = tempnam(sys_get_temp_dir(), 'mw-discord-');
$previousDiscordLog = ini_set('error_log', $discordLog);
try {
    $oversizedHtml = mw_share_html($template, $oversized);
    check(!str_contains($oversizedHtml, 'id="discord:component-embed"'), 'Oversized summaries fall back to Open Graph, not invalid component JSON');
    check(meta_value($oversizedHtml, 'og:description') === $oversized['description'], 'Preserve the full summary even when Discord components cannot fit');
    check(str_contains(file_get_contents($discordLog), '[share-discord]'), 'Log the explicit oversized payload fallback');
} finally {
    ini_set('error_log', $previousDiscordLog);
    unlink($discordLog);
}
check(meta_value(mw_share_html($template, $aiMetadata), 'og:site_name') === 'MostWanted', 'Retain site attribution outside the profile title');
check(str_contains(implode("\n", array_column(mw_share_card_layout($aiMetadata['card'])['blocks'], 'text')), 'Resumen guardado'),
    'Show the saved HEX analysis when it fits without invoking AI');
check($aiMetadata['card']['reasonLabel'] === '', 'Do not spend image space on a redundant details heading');
check(str_contains($aiMetadata['card']['context'], '#42'), 'Keep latest report identity in the image');
$changedAi = $withAi;
$changedAi['aiSummary']['text'] = 'Nuevo resumen actualizado del jugador.';
$changedAiMetadata = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $changedAi]);
check($changedAiMetadata['description'] !== $aiMetadata['description'], 'AI updates change metadata text');
check($changedAiMetadata['image'] !== $aiMetadata['image'], 'A changed saved HEX analysis refreshes the image revision');
$withAi['aiSummary']['stale'] = true;
$staleAi = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $withAi]);
check(!str_contains($staleAi['description'], 'Resumen guardado'), 'Never publish an outdated AI summary as current');
check($staleAi['card']['notice'] === '', 'Do not display technical AI status footers in the image');
check(str_contains($staleAi['description'], 'Expulsa y crashea'), 'Keep real report reason in metadata while AI is pending');
$noReports = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true,
    'player' => ['nickname' => 'Test', 'totalReports' => 0, 'reports' => []]]);
check($noReports['description'] === '0 reportes registrados.', 'Include the known zero count but no empty reason placeholders');
check(!str_contains($noReports['description'], 'votos'), 'Do not invent vote totals for an absent report');
$noReportsDiscord = json_decode(mw_share_discord_json($noReports), true);
$noReportActions = $noReportsDiscord['component']['components'];
check(count(end($noReportActions)['components']) === 2, 'Omit report and vote action when no report exists');
check(!str_contains(mw_share_html($template, $aiMetadata, false), 'id="discord:component-embed"'), 'Do not advertise component embeds on error pages');
foreach ([$playerMetadata, $aiMetadata, $staleAi, $noReports, $metadata] as $entry) {
    $rendered = mw_share_html($template, $entry);
    check(meta_value($rendered, 'description') === meta_value($rendered, 'og:description')
        && meta_value($rendered, 'description') === meta_value($rendered, 'twitter:description'), 'Use the same complete summary across platforms');
}
$previousSite = getenv('MOSTWANTED_TWITTER_SITE');
putenv('MOSTWANTED_TWITTER_SITE=@ExampleBrand');
check(meta_value(mw_share_html($template, $playerMetadata), 'twitter:site') === '@ExampleBrand', 'Use configured account only');
if ($previousSite === false) putenv('MOSTWANTED_TWITTER_SITE');
else putenv('MOSTWANTED_TWITTER_SITE=' . $previousSite);
check(mw_share_report_summary(['communityVerification' => ['up' => 1, 'down' => 0]])['verification'] === '1 voto a favor / 0 en contra', 'Use singular vote count');
$emptyCard = $noReports['card'];
check($emptyCard['reason'] === '' && $emptyCard['reasonLabel'] === '' && $emptyCard['context'] === 'Sin reportes publicados'
    && $emptyCard['stats'] === '' && $emptyCard['avatars'] === [], 'Omit absent RID, crews, categories, labels, dates, votes, evidence and avatar');
$longAi = $withAi;
$longText = str_repeat('Resumen completo con datos reales. ', 60);
$longAi['aiSummary'] = ['text' => $longText, 'stale' => false, 'summaryVersion' => 6, 'reportCount' => 3];
$longMetadata = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $longAi]);
check(str_starts_with($longMetadata['description'], trim($longText)) && !str_contains($longMetadata['description'], '...'), 'Publish the full saved AI summary');
$avatarCard = $playerMetadata['card'];
$avatarCard['evidenceImages'] = [];
$avatarCard['avatars'] = ['https://i.ibb.co/example/avatar.png'];
$avatarCalls = 0;
$withAvatarPng = mw_share_card_canvas_png($avatarCard, static function ($url) use (&$avatarCalls) {
    check($url === 'https://i.ibb.co/example/avatar.png', 'Load only the recorded avatar URL');
    $avatarCalls++;
    $image = imagecreatetruecolor(20, 20);
    imagefill($image, 0, 0, imagecolorallocate($image, 0, 255, 0));
    return $image;
});
check($avatarCalls === 1, 'Include available avatar');
$renderedAvatar = imagecreatefromstring($withAvatarPng);
check((imagecolorat($renderedAvatar, 1060, 150) & 0xFFFFFF) === 0x00FF00, 'Avatar pixels appear beside the player identity');
imagedestroy($renderedAvatar);
$alphaPhoto = imagecreatetruecolor(3, 1);
imagealphablending($alphaPhoto, false);
foreach ([51, 127, 102] as $x => $alpha) {
    imagesetpixel($alphaPhoto, $x, 0, imagecolorallocatealpha($alphaPhoto, 180, 120, 60, $alpha));
}
$rockstarUrl = 'https://prod.cloud.rockstargames.com/members/sc/6266/123/publish/gta5/mpchars/0.png';
mw_share_normalize_avatar_alpha($alphaPhoto, $rockstarUrl);
foreach ([0, 127, 85] as $x => $alpha) {
    check(((imagecolorat($alphaPhoto, $x, 0) >> 24) & 127) === $alpha, 'Match the 5/3 opacity correction, retaining transparency at edges');
    check((imagecolorat($alphaPhoto, $x, 0) & 0xFFFFFF) === 0xB4783C, 'Do not alter avatar RGB values');
}
imagedestroy($alphaPhoto);
$semiTransparentPhoto = static function () {
    $photo = imagecreatetruecolor(20, 20);
    imagealphablending($photo, false);
    imagefill($photo, 0, 0, imagecolorallocatealpha($photo, 180, 120, 60, 51));
    return $photo;
};
$alphaCard = $avatarCard;
$alphaCard['avatars'] = [$rockstarUrl];
$alphaRender = imagecreatefromstring(mw_share_card_canvas_png($alphaCard, $semiTransparentPhoto));
check((imagecolorat($alphaRender, 1060, 150) & 0xFFFFFF) === 0xB4783C, 'Normalize Rockstar avatar pixels before compositing onto the dark card');
imagedestroy($alphaRender);
$customRender = imagecreatefromstring(mw_share_card_canvas_png($avatarCard, $semiTransparentPhoto));
check((imagecolorat($customRender, 1060, 150) & 0xFFFFFF) !== 0xB4783C, 'Do not normalize unrelated custom avatar transparency');
imagedestroy($customRender);
$alphaCard['avatars'] = [];
$alphaCard['evidenceImages'] = [$rockstarUrl];
$alphaLayout = mw_share_card_layout($alphaCard);
$evidenceSlot = $alphaLayout['evidence'][0];
$evidenceRender = imagecreatefromstring(mw_share_card_canvas_png($alphaCard, $semiTransparentPhoto));
check((imagecolorat($evidenceRender, $evidenceSlot['x'] + (int) ($evidenceSlot['width'] / 2),
    $evidenceSlot['y'] + (int) ($evidenceSlot['height'] / 2)) & 0xFFFFFF) !== 0xB4783C, 'Never normalize evidence transparency even with a Rockstar URL');
imagedestroy($evidenceRender);
foreach (['http://i.ibb.co/a.png', 'https://127.0.0.1/a.png', 'https://example.com/a.png', 'https://i.ibb.co@localhost/a.png'] as $url) {
    try {
        mw_share_avatar_bytes($url);
        throw new LogicException('Expected unsafe avatar URL rejection');
    } catch (RuntimeException $error) {
        check(str_contains($error->getMessage(), 'not supported'), 'Reject unapproved avatar downloads before network access');
    }
}
$noAvatarCalls = 0;
mw_share_card_png($emptyCard, static function () use (&$noAvatarCalls) { $noAvatarCalls++; throw new LogicException('No avatar should be loaded'); });
check($noAvatarCalls === 0, 'No invented avatar when no URL exists');
$galleryReport = $report;
$galleryReport['severity'] = 'baja';
$galleryReport['labels'] = ['Spawnkill'];
$galleryReport['avatar1'] = '';
$galleryReport['evidence'] = [
    ['url' => 'https://i.ibb.co/example/a.png', 'contentType' => 'image/png'],
    ['url' => 'https://i.ibb.co/example/movie.mp4', 'contentType' => 'video/mp4'],
    ['url' => 'https://i.ibb.co/example/a.png', 'contentType' => 'image/png'],
    ['url' => 'https://i.ibb.co/example/b.jpg'],
    ['url' => 'https://i.ibb.co/example/c.webp', 'contentType' => 'image/webp'],
    ['url' => 'https://i.ibb.co/example/d.gif', 'contentType' => 'image/gif'],
    ['url' => 'http://i.ibb.co/example/e.png', 'contentType' => 'image/png'],
];
$gallery = mw_share_metadata('/reporte/42', static fn() => ['ok' => true, 'report' => $galleryReport]);
check(count($gallery['card']['evidenceImages']) === 3, 'Select at most three distinct HTTPS image evidences, not videos');
$galleryLayout = mw_share_card_layout($gallery['card']);
$lastBlock = end($galleryLayout['blocks']);
$lastBottom = $lastBlock['y'] + count(mw_share_card_lines($lastBlock['text'], $lastBlock['width'], $lastBlock['scale'])) * 19 * $lastBlock['scale'];
check($galleryLayout['evidence'][0]['y'] > $lastBottom, 'Evidence never covers the full report text');
check($galleryLayout['evidence'][0]['height'] >= 300, 'Give evidence at least 300 pixels of height for larger thumbnails');
$galleryCalls = [];
$galleryPng = mw_share_card_canvas_png($gallery['card'], static function ($url, $kind) use (&$galleryCalls) {
    check($kind === 'evidence', 'Use evidence-specific image download limits');
    $galleryCalls[] = $url;
    $photo = imagecreatetruecolor(400, 100);
    imagefill($photo, 0, 0, imagecolorallocate($photo, 0, 255, 0));
    return $photo;
});
check($galleryCalls === $gallery['card']['evidenceImages'], 'Load the actual evidence URLs');
$galleryImage = imagecreatefromstring($galleryPng);
foreach ($galleryLayout['evidence'] as $slot) {
    check((imagecolorat($galleryImage, $slot['x'] + (int) ($slot['width'] / 2), $slot['y'] + (int) ($slot['height'] / 2)) & 0xFFFFFF) === 0x00FF00,
        'Each evidence thumbnail is visible');
    check((imagecolorat($galleryImage, $slot['x'] + 1, $slot['y'] + 1) & 0xFFFFFF) === 0x080A0C, 'Fit without cropping or stretching the evidence');
    $photoWidth = $slot['width'];
    $photoHeight = (int) round($photoWidth / 4);
    $photoTop = $slot['y'] + (int) (($slot['height'] - $photoHeight) / 2);
    check((imagecolorat($galleryImage, $slot['x'] - 4, $photoTop - 4) & 0xFFFFFF) === 0x4ADE80,
        'HUD corners frame the actual photograph without covering it');
}
check((imagecolorat($galleryImage, 1155, 20) & 0xFFFFFF) === 0x121618, 'Use a subtle dotted background');
check((imagecolorat($galleryImage, 60, $galleryLayout['evidence'][0]['y'] - 12) & 0xFFFFFF) === 0x4ADE80,
    'Separate evidence from text with the green catalog conduct accent');
check(imagesy($galleryImage) === $galleryLayout['height'], 'Render the complete gallery canvas before fitting to landscape');
imagedestroy($galleryImage);
$tallPhoto = imagecreatetruecolor(1440, 3200);
ob_start();
imagepng($tallPhoto);
$tallBytes = ob_get_clean();
imagedestroy($tallPhoto);
$decodedEvidence = mw_share_avatar_image($tallBytes, 4096, 8 * 1024 * 1024);
check(imagesy($decodedEvidence) === 3200, 'Support actual tall evidence screenshots within bounded limits');
imagedestroy($decodedEvidence);
try {
    mw_share_avatar_image($tallBytes);
    throw new LogicException('Avatar limits must remain unchanged');
} catch (RuntimeException $error) {
    check(str_contains($error->getMessage(), 'dimensions'), 'Keep stricter avatar dimensions');
}
$galleryPlayer = $player;
$galleryPlayer['reports'][1]['evidence'] = $galleryReport['evidence'];
check(mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $galleryPlayer])['card']['evidenceImages']
    === $gallery['card']['evidenceImages'], 'Player previews use images from the most recent report');
$changedEvidence = $galleryReport;
$changedEvidence['evidence'][0]['url'] = 'https://i.ibb.co/example/replaced.png';
check(mw_share_metadata('/reporte/42', static fn() => ['ok' => true, 'report' => $changedEvidence])['image'] !== $gallery['image'],
    'Replacing evidence invalidates the image revision');
$failedLog = tempnam(sys_get_temp_dir(), 'mw-evidence-');
$previousLog = ini_set('error_log', $failedLog);
try {
    check(getimagesizefromstring(mw_share_card_png($gallery['card'], static function () {
        throw new RuntimeException('Download unavailable');
    }))['mime'] === 'image/png', 'Unavailable evidence preserves the rest of the card');
    check(str_contains(file_get_contents($failedLog), '[share-evidence]'), 'Log unavailable evidence explicitly');
} finally {
    ini_set('error_log', $previousLog);
    unlink($failedLog);
}
$profileLayout = mw_share_card_layout($playerMetadata['card']);
$profileText = implode("\n", array_column($profileLayout['blocks'], 'text'));
foreach (["KAITH'S REBELS", 'PERFIL DEL JUGADOR', 'DATOS REGISTRADOS DEL JUGADOR', 'Fecha del ultimo reporte', 'Resumen HEX'] as $removed) {
    check(!str_contains($profileText, $removed), 'Remove nonessential image text: ' . $removed);
}
check($profileLayout['blocks'][0]['text'] === 'MOSTWANTED'
    && $profileLayout['blocks'][1]['text'] === $player['nickname'], 'Prioritize player identity directly after the compact brand');
check(str_contains($profileText, 'MODDER') && str_contains($profileText, '2 votos a favor / 1 en contra'), 'Keep report categories and community evidence visible');
check(mw_share_avatars(['avatar1' => '', 'avatar2' => 'https://i.ibb.co/example/second.png']) === ['https://i.ibb.co/example/second.png'], 'Use the secondary recorded avatar when primary is absent');
check(mw_share_avatars(['avatar1' => 'https://i.ibb.co/a.png', 'avatar2' => 'https://i.ibb.co/a.png']) === ['https://i.ibb.co/a.png'], 'Do not repeat identical avatars');
$twoAvatarPlayer = $player;
$twoAvatarPlayer['avatar1'] = 'https://i.ibb.co/first.png';
$twoAvatarPlayer['avatar2'] = 'https://i.ibb.co/second.png';
$twoAvatarMetadata = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $twoAvatarPlayer]);
$twoAvatarCard = $twoAvatarMetadata['card'];
$twoAvatarCard['evidenceImages'] = [];
$twoAvatarLayout = mw_share_card_layout($twoAvatarCard);
$loadedAvatars = [];
$twoAvatarPng = mw_share_card_canvas_png($twoAvatarCard, static function ($url, $kind) use (&$loadedAvatars) {
    check($kind === 'avatar', 'Load both avatars using avatar limits');
    $loadedAvatars[] = $url;
    $photo = imagecreatetruecolor(20, 20);
    imagefill($photo, 0, 0, imagecolorallocate($photo, 0, count($loadedAvatars) === 1 ? 255 : 0, 255));
    return $photo;
});
check($loadedAvatars === $twoAvatarCard['avatars'], 'Load both recorded player avatars');
$twoAvatarImage = imagecreatefromstring($twoAvatarPng);
foreach ($twoAvatarLayout['avatars'] as $index => $slot) {
    check($slot['y'] === 30 && $slot['x'] >= 789, 'Position avatars side by side in the top-right corner');
    check((imagecolorat($twoAvatarImage, $slot['x'] + 85, $slot['y'] + 85) & 0xFFFFFF) === ($index === 0 ? 0x00FFFF : 0x0000FF),
        'Both avatars remain visible');
}
foreach ($twoAvatarLayout['blocks'] as $block) {
    check($block['y'] >= 218 || 55 + $block['width'] < $twoAvatarLayout['avatars'][0]['x'], 'Text does not overlap avatars');
}
imagedestroy($twoAvatarImage);
$identityPlayer = $player;
$identityPlayer['aliases'] = [['alias' => $player['nickname']], ['alias' => 'rusiochikito']];
$identityPlayer['reports'][1]['aliases'] = ['rusiochikito', 'Otro nombre'];
$identityPlayer['reports'][1]['crews'] = [['name' => 'FastDecendents'], ['name' => 'Crew Uno']];
$identityPlayer['reports'][1]['labels'] = [['label' => 'Crash'], ['label' => str_repeat('Conducta larga ', 15)]];
$identity = mw_share_metadata('/jugador/Test', static fn() => ['ok' => true, 'found' => true, 'player' => $identityPlayer]);
check(str_contains($identity['card']['reason'], 'Otros nombres: rusiochikito, Otro nombre'), 'Merge structured player aliases and report aliases without repeating the current nickname');
check(str_contains($identity['card']['reason'], 'Crews: Crew Uno, FastDecendents'), 'Include profile and reported crews without duplicates');
check(!str_contains($identity['card']['reason'], 'Conductas reportadas'), 'Render conduct as tags instead of a prose field');
$identityLayout = mw_share_card_layout($identity['card']);
check(count($identityLayout['tags']) === 2 && $identityLayout['tags'][0]['text'] === 'Crash', 'Lay out each reported conduct as an individual tag');
check($identityLayout['tags'][0]['scale'] === 1 && $identityLayout['tags'][0]['height'] < 38, 'Render conduct tags with compact text and spacing');
foreach ($identityLayout['tags'] as $tag) {
    check($tag['x'] >= 55 && $tag['x'] + $tag['width'] <= 1145, 'Wrap long tags within the image');
    check($tag['y'] + $tag['height'] < $identityLayout['evidence'][0]['y'], 'Keep tags above the evidence gallery');
}
$identityPng = imagecreatefromstring(mw_share_card_canvas_png($identity['card']));
$tag = $identityLayout['tags'][0];
check((imagecolorat($identityPng, $tag['x'] + 8, $tag['y']) & 0xFFFFFF) === 0xF1EF4F, 'Render catalog conduct tags with the matching yellow accent');
imagedestroy($identityPng);
foreach ([
    ['Spawnkill', 'low'], ['Crash', 'medium'], ['Wallhack / ESP', 'high'],
    ['Divulgación de información privada (doxxing)', 'critical'], ['Unknown', 'neutral'],
] as [$label, $expected]) {
    check(mw_share_risk([['labels' => [['label' => $label]]]]) === $expected, 'Use catalog score for ' . $label);
}
check(mw_share_risk([['severity' => 'BAJA', 'labels' => ['Crash']]]) === 'medium', 'Retired severity never overrides catalog conduct colors');
check(mw_share_risk([['severity' => 'invalid', 'labels' => ['Crash']]]) === 'medium', 'Unknown severity uses known conduct scores');
check(mw_share_risk([['analysis' => ['severidad' => 'Crítica']]]) === 'neutral', 'Ignore nested legacy severity without known conducts');
check(mw_share_risk([['severity' => 'baja'], ['severity' => 'alta']]) === 'neutral', 'Profiles no longer derive colors from severity');
check(mw_share_risk([['labels' => ['Spawnkill']], ['labels' => ['Wallhack / ESP']]]) === 'high', 'Profiles retain the maximum known catalog conduct color');
foreach (['neutral' => 0xAAB9CC, 'low' => 0x4ADE80, 'medium' => 0xF1EF4F, 'high' => 0xFFA440, 'critical' => 0xFF4B55] as $risk => $expectedColor) {
    $riskCard = $emptyCard;
    $riskCard['risk'] = $risk;
    $rendered = imagecreatefromstring(mw_share_card_canvas_png($riskCard));
    check((imagecolorat($rendered, 35, 25) & 0xFFFFFF) === $expectedColor, 'Render exact palette for ' . $risk);
    imagedestroy($rendered);
}
$emptyReport = mw_share_metadata('/reporte/42', static fn() => ['ok' => true, 'report' => ['id' => 42, 'nickname' => 'Player']]);
check($emptyReport['description'] === '' && $emptyReport['card']['reason'] === '' && $emptyReport['card']['stats'] === ''
    && $emptyReport['card']['context'] === '', 'Do not invent empty report field values');
$cacheKey = 'test:' . bin2hex(random_bytes(16));
$cacheDirectory = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'mostwanted-previews-'
    . substr(hash('sha256', dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public'), 0, 16);
$cacheFile = $cacheDirectory . DIRECTORY_SEPARATOR . hash('sha256', $cacheKey) . '.cache';
$cacheCalls = 0;
try {
    $generate = static function () use (&$cacheCalls) { return ['generation' => ++$cacheCalls]; };
    check(mw_share_cached($cacheKey, $generate, 'one')['generation'] === 1, 'Generate first cached value');
    check(mw_share_cached($cacheKey, $generate, 'one')['generation'] === 1, 'Warm requests reuse cached value');
    check(mw_share_cached($cacheKey, $generate, 'two')['generation'] === 2, 'Content revision invalidates cache');
    $entry = json_decode(file_get_contents($cacheFile), true);
    $entry['expires'] = time() - 1;
    file_put_contents($cacheFile, json_encode($entry));
    check(mw_share_cached($cacheKey, $generate, 'two')['generation'] === 3, 'Expired cache refreshes source');
    try {
        mw_share_cached($cacheKey, static function () { throw new RuntimeException('upstream failure'); }, 'failure');
        throw new LogicException('Expected upstream failure');
    } catch (RuntimeException $error) {
        check($error->getMessage() === 'upstream failure', 'Never cache a success-shaped fallback');
    }
    check(mw_share_cached($cacheKey, $generate, 'failure')['generation'] === 4, 'Failed generation remains retryable');
} finally {
    if (is_file($cacheFile)) unlink($cacheFile);
}

$seoPlayer = ['nickname' => 'Seo & Co', 'rid' => '177292272', 'totalReports' => 2,
    'aliases' => [['alias' => 'OldName']], 'crews' => [['name' => 'Crew Seo']],
    'avatar1' => 'https://example.com/seo.png',
    'reports' => [
        ['id' => 7, 'createdAt' => '2026-10-22 22:41:00', 'reason' => 'Primer motivo', 'categories' => ['GRIEFER']],
        ['id' => 9, 'createdAt' => '2026-10-31 23:50:38', 'reason' => 'Crash al apuntarle', 'categories' => ['MODDER'],
            'reporter' => ['id' => 'private-reporter']],
    ]];
$seoHtml = mw_share_response('/jugador/Seo%20%26%20Co', $template,
    static fn() => ['ok' => true, 'found' => true, 'player' => $seoPlayer])['html'];
check(!str_contains($seoHtml, '<!--app-shell-->') && !str_contains($seoHtml, 'id="site-structured-data"'), 'Replace the homepage shell and homepage structured data');
check(substr_count($seoHtml, '<h1>') === 1 && str_contains($seoHtml, '<h1>Perfil de Seo &amp; Co</h1>'), 'Escaped player heading');
check(str_contains($seoHtml, '<a href="/reporte/9">Reporte #9</a>') && str_contains($seoHtml, '<time datetime="2026-10-31">'), 'List crawlable latest reports');
check(str_contains($seoHtml, '<dd>177292272</dd>') && str_contains($seoHtml, '<dd>OldName</dd>') && str_contains($seoHtml, '<dd>Crew Seo</dd>'), 'Expose identity facts in HTML');
check(str_contains($seoHtml, 'No implica una confirmación oficial'), 'Community disclaimer is visible to crawlers');
check(!str_contains($seoHtml, 'private-reporter'), 'Never expose reporter identity');
$seoDom = new DOMDocument();
@$seoDom->loadHTML('<?xml encoding="UTF-8">' . $seoHtml);
$seoSchemaNodes = (new DOMXPath($seoDom))->query('//script[@type="application/ld+json"]');
check($seoSchemaNodes->length === 1, 'Exactly one structured-data block on profile pages');
$seoSchema = json_decode($seoSchemaNodes->item(0)->textContent, true, 512, JSON_THROW_ON_ERROR);
check($seoSchema['@type'] === 'ProfilePage' && $seoSchema['mainEntity']['name'] === 'Seo & Co', 'Profile entity');
check($seoSchema['mainEntity']['identifier']['value'] === '177292272' && $seoSchema['mainEntity']['alternateName'] === ['OldName'], 'Person RID and aliases');
check($seoSchema['dateModified'] === '2026-10-31' && count($seoSchema['breadcrumb']['itemListElement']) === 2, 'Freshness and breadcrumbs');

$seoReport = mw_share_response('/reporte/9', $template, static fn() => ['ok' => true, 'report' =>
    ['id' => 9, 'nickname' => 'Seo & Co', 'rid' => '177292272', 'createdAt' => '2026-10-31 23:50:38', 'reason' => 'Crash', 'categories' => ['MODDER']]])['html'];
check(str_contains($seoReport, 'href="/jugador/Seo%20%26%20Co"'), 'Report links to the player profile');
$seoDom = new DOMDocument();
@$seoDom->loadHTML('<?xml encoding="UTF-8">' . $seoReport);
$seoSchema = json_decode((new DOMXPath($seoDom))->query('//script[@type="application/ld+json"]')->item(0)->textContent, true, 512, JSON_THROW_ON_ERROR);
check($seoSchema['datePublished'] === '2026-10-31' && $seoSchema['about']['identifier']['value'] === '177292272'
    && count($seoSchema['breadcrumb']['itemListElement']) === 3, 'Report structured data references the player');

require dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'sitemap.php';
$sitemapCalls = [];
$entries = mw_sitemap_entries(static function ($endpoint) use (&$sitemapCalls) {
    $sitemapCalls[] = $endpoint;
    if (str_contains($endpoint, 'page=1&')) {
        return ['ok' => true, 'items' => array_map(static fn($i) => ['id' => $i, 'nickname' => $i % 2 ? 'Odd Player' : 'even', 'createdAt' => '2026-10-' . sprintf('%02d', $i % 28 + 1) . ' 10:00:00'], range(1, 100))];
    }
    return ['ok' => true, 'items' => [['id' => 101, 'nickname' => 'odd player', 'createdAt' => '2026-11-05 10:00:00'], ['id' => 102, 'nickname' => 'bad/name']]];
});
check($sitemapCalls === ['/reports?page=1&per_page=100', '/reports?page=2&per_page=100'], 'Paginate the report list');
$locs = array_column($entries, 'loc');
check($locs[0] === MW_SHARE_ORIGIN . '/' && $entries[0]['lastmod'] === '2026-11-05', 'Homepage first with latest change');
check(in_array(MW_SHARE_ORIGIN . '/jugador/Odd%20Player', $locs, true) && !in_array(MW_SHARE_ORIGIN . '/jugador/odd%20player', $locs, true), 'Deduplicate players case-insensitively');
check(!array_filter($locs, static fn($loc) => str_contains($loc, 'bad')), 'Skip unroutable player names');
check(count(array_filter($locs, static fn($loc) => str_contains($loc, '/reporte/'))) === 102, 'Include every report');
$xml = mw_sitemap_xml($entries);
check(str_starts_with($xml, '<?xml') && simplexml_load_string($xml) !== false, 'Valid sitemap XML');
echo "OK SEO profile/report content, structured data and sitemap\n";
echo "OK route-specific report/player HTML, canonical, images, escaping, errors and application shell\n";
