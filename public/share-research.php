<?php

function mw_share_stat_number($value) {
    if (!preg_match('/^([\d,]+(?:\.\d+)?)([KMBT])?$/D', trim((string) $value), $match)) return null;
    $amount = (float) str_replace(',', '', $match[1]) * (['K' => 1e3, 'M' => 1e6, 'B' => 1e9, 'T' => 1e12][$match[2] ?? ''] ?? 1);
    return is_finite($amount) ? ['amount' => $amount, 'approximate' => !empty($match[2])] : null;
}

function mw_share_stat_duration($value) {
    $text = trim((string) $value);
    if (preg_match('/^(\d+):([0-5]\d):([0-5]\d)$/D', $text, $match)) {
        $seconds = (float) $match[1] * 3600 + (int) $match[2] * 60 + (int) $match[3];
        return is_finite($seconds) ? $seconds : null;
    }
    if (!preg_match('/^(?:\d+\s*[dhms]\s*)+$/D', $text)) return null;
    preg_match_all('/(\d+)\s*([dhms])/', $text, $matches, PREG_SET_ORDER);
    $seconds = 0;
    foreach ($matches as $match) $seconds += (float) $match[1] * ['d' => 86400, 'h' => 3600, 'm' => 60, 's' => 1][$match[2]];
    return is_finite($seconds) ? $seconds : null;
}

function mw_share_career_section($rid, $platform, $section, callable $fetch) {
    try {
        $data = $fetch('/external/socialclub/career?' . http_build_query([
            'rid' => $rid, 'platform' => $platform, 'section' => $section,
        ], '', '&', PHP_QUERY_RFC3986));
        if (($data['ok'] ?? null) !== true || !is_bool($data['hasCareer'] ?? null) || !is_array($data['rows'] ?? null)) {
            throw new RuntimeException('Invalid career response.', 502);
        }
        return $data;
    } catch (RuntimeException $error) {
        error_log('[share-research] Career section omitted: ' . $error->getMessage());
        return null;
    }
}

function mw_share_player_research($rid, callable $fetch) {
    if (!ctype_digit($rid)) return null;
    $platform = 'pc';
    $overview = mw_share_career_section($rid, $platform, 'overview', $fetch);
    if ($overview === null) return null;
    if (!$overview['hasCareer']) {
        $platform = 'pcalt';
        $overview = mw_share_career_section($rid, $platform, 'overview', $fetch);
        if ($overview === null || !$overview['hasCareer']) return null;
    }
    $stats = mw_share_career_section($rid, $platform, 'stats', $fetch);
    $rows = [];
    foreach (array_merge($overview['rows'], !empty($stats['hasCareer']) ? $stats['rows'] : []) as $row) {
        if (is_array($row) && is_string($row['key'] ?? null) && is_scalar($row['value'] ?? null) && !isset($rows[$row['key']])) {
            $rows[$row['key']] = (string) $row['value'];
        }
    }
    $number = static fn($key) => mw_share_stat_number($rows[$key] ?? '');
    $metrics = [];
    $rank = $number('Rank');
    if ($rank !== null) $metrics[] = [
        'label' => 'RANGO', 'value' => ($rank['approximate'] ? '~' : '') . number_format($rank['amount'], 0, ',', '.'),
        'note' => $number('RP') !== null ? 'RP: ' . str_replace('.', ',', $rows['RP']) : '',
    ];
    $seconds = mw_share_stat_duration($rows['TOTAL_PLAYING_TIME'] ?? '');
    if ($seconds !== null) $metrics[] = [
        'label' => 'TIEMPO DE JUEGO', 'value' => number_format(floor($seconds / 3600), 0, ',', '.') . ' h ' . str_pad((string) (int) floor(fmod($seconds, 3600) / 60), 2, '0', STR_PAD_LEFT) . ' m',
        'note' => 'Horas y minutos registrados',
    ];
    $kd = $number('MPPLY_KILL_DEATH_RATIO');
    $kills = $number('MPPLY_KILLS_PLAYERS');
    $deaths = $number('MPPLY_DEATHS_PLAYER');
    if ($kd === null && $kills !== null && $deaths !== null && $deaths['amount'] > 0) {
        $kd = ['amount' => $kills['amount'] / $deaths['amount'], 'approximate' => $kills['approximate'] || $deaths['approximate']];
    }
    if ($kd !== null) $metrics[] = [
        'label' => 'K/D JUGADORES', 'value' => ($kd['approximate'] ? '~' : '') . number_format($kd['amount'], 2, ',', '.'),
        'note' => $kills !== null && $deaths !== null
            ? ($kills['approximate'] ? '~' : '') . number_format($kills['amount'], 0, ',', '.') . ' bajas / '
                . ($deaths['approximate'] ? '~' : '') . number_format($deaths['amount'], 0, ',', '.') . ' muertes' : '',
    ];
    $competitive = [];
    foreach ([
        ['Carreras', 'MPPLY_TOTAL_RACES_WON', 'MPPLY_TOTAL_RACES_LOST', false],
        ['Partidas a muerte', 'MPPLY_TOTAL_DEATHMATCH_WON', 'MPPLY_TOTAL_DEATHMATCH_LOST', false],
        ['Paracaidas', 'MPPLY_BJ_WINS', 'MPPLY_BJ_LOST', false],
        ['Dardos', 'MPPLY_DARTS_TOTAL_WINS', 'MPPLY_DARTS_TOTAL_MATCHES', true],
        ['Tenis', 'MPPLY_TENNIS_MATCHES_WON', 'MPPLY_TENNIS_MATCHES_LOST', false],
        ['Golf', 'MPPLY_GOLF_WINS', 'MPPLY_GOLF_LOSSES', false],
    ] as [$label, $winsKey, $otherKey, $isTotal]) {
        $wins = $number($winsKey);
        $other = $number($otherKey);
        if ($wins === null || $other === null) continue;
        $total = $isTotal ? $other['amount'] : $wins['amount'] + $other['amount'];
        if (!is_finite($total) || $total <= 0 || $wins['amount'] > $total) continue;
        $rate = $wins['amount'] / $total;
        $approximate = $wins['approximate'] || $other['approximate'];
        $competitive[] = [
            'label' => strtoupper($label),
            'value' => ($approximate ? '~' : '') . number_format($rate * 100, 1, ',', '.') . '%',
            'note' => number_format($wins['amount'], 0, ',', '.') . ' ganadas / ' . number_format($total - $wins['amount'], 0, ',', '.') . ' perdidas / ' . number_format($total, 0, ',', '.') . ' partidas' . ($approximate ? ' (~)' : ''),
            'rate' => $rate, 'total' => $total,
        ];
    }
    usort($competitive, static fn($a, $b) => $b['total'] <=> $a['total']);
    return ['platform' => $platform === 'pc' ? 'PC Legacy' : 'PC Enhanced', 'metrics' => $metrics, 'competitive' => array_slice($competitive, 0, 2)];
}

function mw_share_observed_name($player) {
    $latest = 0;
    $history = $player['nameHistory'] ?? $player['names'] ?? [];
    if (!is_array($history)) return '';
    foreach ($history as $entry) {
        if (!is_array($entry) || !is_numeric($entry['time'] ?? null) || !is_string($entry['name'] ?? null)) continue;
        $time = (float) $entry['time'];
        if ($time > 0 && $time <= time() && strcasecmp($entry['name'] ?? '', $player['nickname'] ?? '') === 0) $latest = max($latest, (int) $time);
    }
    return $latest > 0 ? gmdate('d/m/Y', $latest) : '';
}
