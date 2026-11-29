<?php

require_once __DIR__ . DIRECTORY_SEPARATOR . 'share-avatar.php';

function mw_share_card_lines($text, $width, $scale) {
    $encoded = iconv('UTF-8', 'ISO-8859-1//TRANSLIT', $text);
    if ($encoded === false) throw new RuntimeException('Cannot encode preview card text.', 502);
    $columns = max(1, (int) floor($width / (9 * $scale)));
    return $text === '' ? [] : explode("\n", wordwrap($encoded, $columns, "\n", true));
}

function mw_share_card_profile_sections($card, $y, $limit) {
    $blocks = [];
    $panels = [];
    $hex = $card['hex'] ?? '';
    if ($hex !== '') {
        $extract = '';
        foreach (preg_split('/(?<=[.!?])\s+/u', $hex) as $sentence) {
            $candidate = trim($extract . ' ' . $sentence);
            if (count(mw_share_card_lines($candidate, 1090, 1)) > 4) break;
            $extract = $candidate;
        }
        $height = count(mw_share_card_lines($extract, 1090, 1)) * 19 + 58;
        if ($extract !== '' && $y + $height <= $limit) {
            $blocks[] = ['text' => $extract === $hex ? 'ANALISIS HEX' : 'ANALISIS HEX / EXTRACTO', 'y' => $y, 'width' => 1090, 'scale' => 1, 'color' => 'muted'];
            $blocks[] = ['text' => $extract, 'y' => $y + 24, 'width' => 1090, 'scale' => 1, 'color' => 'white'];
            $blocks[] = ['text' => 'Analisis orientativo: no confirma el uso de mods.', 'y' => $y + $height - 26, 'width' => 1090, 'scale' => 1, 'color' => 'muted'];
            $y += $height + 12;
        }
    }
    $appendRow = static function ($heading, $items) use (&$y, &$blocks, &$panels, $limit) {
        if (!$items) return;
        $count = count($items);
        $width = (int) floor((1090 - ($count - 1) * 18) / $count);
        $height = 0;
        foreach ($items as $item) {
            $height = max($height, 16 + count(mw_share_card_lines($item['label'], $width - 32, 1)) * 19
                + count(mw_share_card_lines($item['value'], $width - 32, 2)) * 38
                + count(mw_share_card_lines($item['note'], $width - 32, 1)) * 19 + (isset($item['rate']) ? 14 : 0));
        }
        if ($y + 24 + $height + 16 > $limit) return;
        $blocks[] = ['text' => $heading, 'y' => $y, 'width' => 1090, 'scale' => 1, 'color' => 'muted'];
        $y += 24;
        foreach ($items as $index => $item) {
            $x = 55 + $index * ($width + 18);
            $panels[] = ['x' => $x, 'y' => $y, 'width' => $width, 'height' => $height, 'rate' => $item['rate'] ?? null];
            $textY = $y + 8;
            foreach ([['label', 1, 'muted'], ['value', 2, 'white'], ['note', 1, 'muted']] as [$key, $scale, $color]) {
                if ($item[$key] === '') continue;
                $blocks[] = ['text' => $item[$key], 'x' => $x + 16, 'y' => $textY, 'width' => $width - 32, 'scale' => $scale, 'color' => $color];
                $textY += count(mw_share_card_lines($item[$key], $width - 32, $scale)) * 19 * $scale;
            }
        }
        $y += $height + 16;
    };
    $research = $card['research'] ?? null;
    if ($research !== null) {
        $appendRow('ACTIVIDAD REGISTRADA / ' . strtoupper($research['platform']), $research['metrics']);
        $appendRow('RESULTADOS COMPETITIVOS / % DE VICTORIAS', $research['competitive']);
    }
    $history = trim(($card['reason'] ?? '') . (!empty($card['observedName']) ? "\nNombre observado: " . $card['observedName'] : ''));
    $height = count(mw_share_card_lines($history, 1090, 1)) * 19 + 12;
    if ($history !== '' && $y + $height <= $limit) {
        $blocks[] = ['text' => $history, 'y' => $y, 'width' => 1090, 'scale' => 1, 'color' => 'muted'];
        $y += $height;
    }
    return ['blocks' => $blocks, 'panels' => $panels, 'y' => $y];
}

function mw_share_card_layout($card) {
    $y = 30;
    $blocks = [];
    $tags = [];
    $avatars = [];
    $crewEmblems = [];
    $crewFacts = [];
    $panels = [];
    $profile = !empty($card['responsive']);
    $avatarUrls = array_slice($card['avatars'] ?? [], 0, 2);
    $avatarLeft = 1145 - count($avatarUrls) * 170 - max(0, count($avatarUrls) - 1) * 16;
    foreach ($avatarUrls as $index => $url) {
        $avatars[] = ['url' => $url, 'x' => $avatarLeft + $index * 186, 'y' => 30, 'width' => 170, 'height' => 170];
    }
    foreach ([
        ['MOSTWANTED', 2, 'red'],
        [$card['heading'], 2, 'muted'],
        [$card['name'], 4, 'white'],
        [$card['context'], 2, 'red'],
        [$card['reason'] !== '' ? ($card['reasonLabel'] ?? 'MOTIVO REPORTADO') : '', 2, 'muted'],
        [$card['reason'], 2, 'white'],
        [$card['stats'], 2, 'white'],
        [$card['notice'], 1, 'muted'],
    ] as $index => [$text, $scale, $color]) {
        if ($profile && in_array($index, [4, 5, 7], true)) continue;
        if ($index === 6 && !empty($card['tags'])) {
            $x = 55;
            $rowHeight = 0;
            $tagRows = 1;
            foreach ($card['tags'] as $tag) {
                $lines = mw_share_card_lines($tag, 1058, 1);
                $width = min(1090, max(array_map('strlen', $lines)) * 9 + 20);
                $height = count($lines) * 19 + 10;
                if ($x + $width > 1145) {
                    if ($profile && $tagRows >= 2) break;
                    $tagRows++;
                    $x = 55; $y += $rowHeight + 8; $rowHeight = 0;
                }
                $tags[] = ['text' => $tag, 'x' => $x, 'y' => $y, 'width' => $width, 'height' => $height, 'scale' => 1];
                $x += $width + 8;
                $rowHeight = max($rowHeight, $height);
            }
            $y += $rowHeight + 14;
        }
        if ($index === 6 && !empty($card['crew'])) {
            $crew = $card['crew'];
            $top = max($y, 218);
            $y = $top;
            $emblemSize = 104;
            $crewTextX = 55 + $emblemSize + 24;
            $crewTextWidth = 1145 - $crewTextX;
            $crewEmblems[] = [
                'url' => 'https://prod.cloud.rockstargames.com/crews/sc/6266/' . $crew['id'] . '/publish/emblem/emblem_256.png',
                'x' => 55, 'y' => $top, 'width' => $emblemSize, 'height' => $emblemSize,
            ];
            foreach ([
                ['CREW: ' . $crew['name'] . ($crew['tag'] !== '' ? ' [' . strtoupper($crew['tag']) . ']' : ''), 2, 'white'],
                [$crew['motto'], 1, 'muted'],
            ] as [$crewText, $crewScale, $crewColor]) {
                $lines = mw_share_card_lines($crewText, $crewTextWidth, $crewScale);
                if (!$lines) continue;
                $blocks[] = ['text' => $crewText, 'x' => $crewTextX, 'y' => $y, 'width' => $crewTextWidth, 'scale' => $crewScale, 'color' => $crewColor];
                $y += count($lines) * 19 * $crewScale + 10;
            }
            $factX = $crewTextX;
            $factHeight = 0;
            foreach ([
                ['members', $crew['memberCount'] !== null ? $crew['memberCount'] . ' integrantes' : ''],
                ['division', $crew['division'] !== '' ? 'Division ' . $crew['division'] : ''],
                ['type', $crew['type']],
                [$crew['privacy'] === 'Privada' ? 'lock' : 'globe', $crew['privacy']],
                ['calendar', $crew['createdAt'] !== '' ? 'Creada ' . $crew['createdAt'] : ''],
            ] as [$icon, $factText]) {
                if ($factText === '') continue;
                $lines = mw_share_card_lines($factText, $crewTextWidth - 28, 1);
                $factWidth = max(array_map('strlen', $lines)) * 9 + 28;
                if ($factX + $factWidth > 1145) { $factX = $crewTextX; $y += $factHeight + 8; $factHeight = 0; }
                $crewFacts[] = ['icon' => $icon, 'text' => $factText, 'x' => $factX, 'y' => $y, 'width' => $factWidth];
                $factHeight = max($factHeight, count($lines) * 19);
                $factX += $factWidth + 18;
            }
            $y += $factHeight;
            $y = max($y, $top + $emblemSize) + 18;
        }
        if ($index === 4 && $avatars) $y = max($y, 218);
        $width = $avatars && $y < 218 ? $avatarLeft - 55 - 20 : 1090;
        $lines = mw_share_card_lines($text, $width, $scale);
        if (!$lines) continue;
        $blocks[] = ['text' => $text, 'y' => $y, 'width' => $width, 'scale' => $scale, 'color' => $color];
        $hasRid = $index === 2 && !empty($card['rid']);
        $y += count($lines) * 19 * $scale + ($hasRid ? 8 : 18);
        if ($hasRid) {
            $y -= (19 - imagefontheight(5)) * $scale;
            $ridText = 'RID: ' . $card['rid'];
            $ridWidth = $avatars && $y < 218 ? $avatarLeft - 55 - 20 : 1090;
            $blocks[] = ['text' => $ridText, 'y' => $y, 'width' => $ridWidth, 'scale' => 1, 'color' => 'muted'];
            $y += count(mw_share_card_lines($ridText, $ridWidth, 1)) * 19 + 18;
        }
    }
    $evidence = [];
    $urls = array_slice($card['evidenceImages'] ?? [], 0, 3);
    if ($profile) {
        $y = max($y, $avatars ? 218 : $y);
        $sections = mw_share_card_profile_sections($card, $y, 848 - ($urls ? 312 : 0));
        $blocks = array_merge($blocks, $sections['blocks']);
        $panels = $sections['panels'];
        $y = $sections['y'];
    }
    if ($urls) {
        $y += 12;
        $height = max(300, min(360, 610 - $y));
        $width = (int) floor((1090 - (count($urls) - 1) * 16) / count($urls));
        foreach ($urls as $index => $url) {
            $evidence[] = ['url' => $url, 'x' => 55 + $index * ($width + 16), 'y' => $y, 'width' => $width, 'height' => $height];
        }
        $y += $height;
    }
    $bottomPadding = !empty($card['responsive']) ? 52 : 20;
    return ['height' => max(630, $y + $bottomPadding), 'blocks' => $blocks, 'panels' => $panels, 'evidence' => $evidence, 'avatars' => $avatars, 'crewEmblems' => $crewEmblems, 'crewFacts' => $crewFacts, 'tags' => $tags];
}

function mw_share_card_photo($image, $photo, $x, $y, $boxWidth, $boxHeight, $accent) {
    $scale = min($boxWidth / imagesx($photo), $boxHeight / imagesy($photo));
    $width = max(1, (int) round(imagesx($photo) * $scale));
    $height = max(1, (int) round(imagesy($photo) * $scale));
    $left = $x + (int) (($boxWidth - $width) / 2);
    $top = $y + (int) (($boxHeight - $height) / 2);
    imagecopyresampled($image, $photo, $left, $top, 0, 0, $width, $height, imagesx($photo), imagesy($photo));
    mw_share_card_corners($image, $left - 4, $top - 4, $width + 8, $height + 8, $accent);
}

function mw_share_card_icon($image, $icon, $x, $y, $color) {
    if ($icon === 'members') {
        imagefilledellipse($image, $x + 9, $y + 4, 6, 6, $color);
        imagefilledellipse($image, $x + 9, $y + 13, 10, 7, $color);
        imageellipse($image, $x + 3, $y + 5, 4, 4, $color);
        imageellipse($image, $x + 15, $y + 5, 4, 4, $color);
        imageline($image, $x, $y + 10, $x, $y + 15, $color);
        imageline($image, $x + 18, $y + 10, $x + 18, $y + 15, $color);
    } elseif ($icon === 'division') {
        foreach ([[1, 10], [7, 6], [13, 1]] as [$left, $top]) {
            imagefilledrectangle($image, $x + $left, $y + $top, $x + $left + 3, $y + 16, $color);
        }
    } elseif ($icon === 'type') {
        imagepolygon($image, [$x + 9, $y, $x + 17, $y + 3, $x + 15, $y + 12, $x + 9, $y + 17, $x + 3, $y + 12, $x + 1, $y + 3], $color);
        imageline($image, $x + 9, $y + 4, $x + 9, $y + 12, $color);
        imageline($image, $x + 5, $y + 8, $x + 13, $y + 8, $color);
    } elseif ($icon === 'lock') {
        imagearc($image, $x + 9, $y + 6, 10, 10, 180, 360, $color);
        imagerectangle($image, $x + 3, $y + 7, $x + 15, $y + 17, $color);
        imagefilledellipse($image, $x + 9, $y + 11, 3, 3, $color);
        imageline($image, $x + 9, $y + 11, $x + 9, $y + 14, $color);
    } elseif ($icon === 'globe') {
        imageellipse($image, $x + 9, $y + 9, 17, 17, $color);
        imageellipse($image, $x + 9, $y + 9, 7, 17, $color);
        imageline($image, $x + 1, $y + 9, $x + 17, $y + 9, $color);
    } elseif ($icon === 'calendar') {
        imagerectangle($image, $x + 1, $y + 3, $x + 17, $y + 17, $color);
        imageline($image, $x + 1, $y + 7, $x + 17, $y + 7, $color);
        imageline($image, $x + 5, $y, $x + 5, $y + 5, $color);
        imageline($image, $x + 13, $y, $x + 13, $y + 5, $color);
    }
}

function mw_share_card_palette($risk) {
    return [
        'neutral' => [170, 185, 204],
        'low' => [74, 222, 128],
        'medium' => [241, 239, 79],
        'high' => [255, 164, 64],
        'critical' => [255, 75, 85],
    ][$risk] ?? [170, 185, 204];
}

function mw_share_card_corners($image, $x, $y, $width, $height, $color) {
    $length = min(16, (int) floor(min($width, $height) / 3));
    foreach ([[$x, $y, 1, 1], [$x + $width - 1, $y, -1, 1],
        [$x, $y + $height - 1, 1, -1], [$x + $width - 1, $y + $height - 1, -1, -1]] as [$left, $top, $dx, $dy]) {
        imageline($image, $left, $top, $left + $dx * $length, $top, $color);
        imageline($image, $left, $top, $left, $top + $dy * $length, $color);
    }
}

function mw_share_card_text($image, $text, $x, $y, $width, $scale, $color) {
    $lines = mw_share_card_lines($text, $width, $scale);
    foreach ($lines as $index => $line) {
        $layer = imagecreatetruecolor(max(1, strlen($line) * imagefontwidth(5)), imagefontheight(5));
        $background = imagecolorallocate($layer, 255, 0, 255);
        imagefill($layer, 0, 0, $background);
        imagecolortransparent($layer, $background);
        imagestring($layer, 5, 0, 0, $line, $color);
        imagecopyresized($image, $layer, $x, $y + $index * 19 * $scale, 0, 0, imagesx($layer) * $scale, imagesy($layer) * $scale, imagesx($layer), imagesy($layer));
        imagedestroy($layer);
    }
}

function mw_share_card_png($card, $loadImage = null) {
    $canvas = imagecreatefromstring(mw_share_card_canvas_png($card, $loadImage));
    if ($canvas === false) throw new RuntimeException('Cannot decode preview canvas.', 503);
    $responsive = !empty($card['responsive']);
    $outputWidth = 1200;
    $outputHeight = $responsive ? imagesy($canvas) : 675;
    $output = imagecreatetruecolor($outputWidth, $outputHeight);
    if ($output === false) {
        imagedestroy($canvas);
        throw new RuntimeException('Cannot create preview image.', 503);
    }
    try {
        imagefill($output, 0, 0, imagecolorallocate($output, 8, 10, 12));
        if ($responsive) {
            imagecopy($output, $canvas, 0, 0, 0, 0, $outputWidth, $outputHeight);
        } else {
            $scale = min(1, 675 / imagesy($canvas));
            $width = max(1, (int) round(1200 * $scale));
            $height = max(1, (int) round(imagesy($canvas) * $scale));
            imagecopyresampled($output, $canvas, (int) ((1200 - $width) / 2), (int) ((675 - $height) / 2),
                0, 0, $width, $height, 1200, imagesy($canvas));
        }
        ob_start();
        try {
            if (!imagepng($output)) throw new RuntimeException('Cannot encode preview image.', 503);
            return ob_get_contents();
        } finally {
            ob_end_clean();
        }
    } finally {
        imagedestroy($canvas);
        imagedestroy($output);
    }
}

function mw_share_card_canvas_png($card, $loadImage = null) {
    if (!function_exists('imagecreatetruecolor') || !function_exists('iconv')) {
        throw new RuntimeException('PHP GD and iconv are required for preview images.', 503);
    }
    $layout = mw_share_card_layout($card);
    $image = imagecreatetruecolor(1200, $layout['height']);
    if ($image === false) throw new RuntimeException('Cannot create preview image.', 503);
    try {
        $background = imagecolorallocate($image, 8, 10, 12);
        $red = imagecolorallocate($image, ...mw_share_card_palette($card['risk'] ?? 'neutral'));
        $white = imagecolorallocate($image, 241, 245, 249);
        $muted = imagecolorallocate($image, 170, 185, 204);
        imagefill($image, 0, 0, $background);
        $grid = imagecolorallocate($image, 18, 22, 24);
        $detail = imagecolorallocate($image, 53, 61, 64);
        for ($x = 35; $x < 1180; $x += 40) {
            for ($y = 20; $y < $layout['height'] - 15; $y += 40) {
                imagesetpixel($image, $x, $y, $grid);
            }
        }
        mw_share_card_corners($image, 30, 15, 1140, $layout['height'] - 30, $detail);
        if ($layout['evidence']) {
            $separatorY = $layout['evidence'][0]['y'] - 12;
            imageline($image, 55, $separatorY, 1145, $separatorY, $detail);
            imageline($image, 55, $separatorY, 135, $separatorY, $red);
        }
        imagefilledpolygon($image, [30, 20, 365, 20, 390, 45, 365, 72, 30, 72], $red);
        for ($x = 405; $x < 480; $x += 25) {
            imageline($image, $x, 65, $x + 20, 35, $red);
        }
        if (!empty($card['responsive'])) {
            mw_share_card_text($image, '+ [ H.E.X. / DOSSIER ] +', 505, 43, 270, 1, $muted);
            foreach ([38, 1162] as $x) {
                imageline($image, $x, 140, $x, $layout['height'] - 45, $detail);
                imageline($image, $x, 140, $x + ($x === 38 ? 8 : -8), 148, $red);
            }
            mw_share_card_text($image, '/ / / END OF FILE / / /', 890, $layout['height'] - 43, 240, 1, $muted);
        }
        imageline($image, 30, 90, 530, 90, $detail);
        imageline($image, 530, 90, 550, 70, $detail);
        imageline($image, 30, $layout['height'] - 25, 180, $layout['height'] - 25, $red);
        imageline($image, 180, $layout['height'] - 25, 195, $layout['height'] - 10, $red);
        if ($loadImage !== null) {
            foreach ($layout['avatars'] as $slot) {
                try {
                    $avatar = $loadImage($slot['url'], 'avatar');
                    try {
                        mw_share_normalize_avatar_alpha($avatar, $slot['url']);
                        mw_share_card_photo($image, $avatar, $slot['x'], $slot['y'], $slot['width'], $slot['height'], $red);
                    } finally {
                        imagedestroy($avatar);
                    }
                } catch (RuntimeException $error) {
                    error_log('[share-avatar] Avatar omitted: ' . $error->getMessage());
                }
            }
            foreach ($layout['crewEmblems'] as $slot) {
                try {
                    $emblem = $loadImage($slot['url'], 'crew');
                    try {
                        mw_share_card_photo($image, $emblem, $slot['x'], $slot['y'], $slot['width'], $slot['height'], $red);
                    } finally {
                        imagedestroy($emblem);
                    }
                } catch (RuntimeException $error) {
                    error_log('[share-crew] Emblem omitted: ' . $error->getMessage());
                }
            }
        }
        $colors = ['red' => $red, 'white' => $white, 'muted' => $muted];
        $panelColor = imagecolorallocate($image, 15, 19, 23);
        foreach ($layout['panels'] as $panel) {
            imagefilledrectangle($image, $panel['x'], $panel['y'], $panel['x'] + $panel['width'], $panel['y'] + $panel['height'], $panelColor);
            imagerectangle($image, $panel['x'], $panel['y'], $panel['x'] + $panel['width'], $panel['y'] + $panel['height'], $detail);
            if ($panel['rate'] !== null) {
                $left = $panel['x'] + 16;
                $top = $panel['y'] + $panel['height'] - 12;
                $width = $panel['width'] - 32;
                imagefilledrectangle($image, $left, $top, $left + $width, $top + 5, $detail);
                if ($panel['rate'] > 0) imagefilledrectangle($image, $left, $top, $left + (int) round($width * $panel['rate']), $top + 5, $muted);
            }
        }
        foreach ($layout['blocks'] as $block) {
            mw_share_card_text($image, $block['text'], $block['x'] ?? 55, $block['y'], $block['width'], $block['scale'],
                $block['text'] === 'MOSTWANTED' ? $background : $colors[$block['color']]);
        }
        foreach ($layout['crewFacts'] as $fact) {
            mw_share_card_icon($image, $fact['icon'], $fact['x'], $fact['y'], $muted);
            mw_share_card_text($image, $fact['text'], $fact['x'] + 28, $fact['y'], $fact['width'] - 28, 1, $muted);
        }
        foreach ($layout['tags'] as $tag) {
            $x = $tag['x']; $y = $tag['y']; $right = $x + $tag['width'] - 1; $bottom = $y + $tag['height'] - 1;
            imagepolygon($image, [$x + 8, $y, $right, $y, $right, $bottom - 8, $right - 8, $bottom, $x, $bottom, $x, $y + 8], $red);
            mw_share_card_text($image, $tag['text'], $x + 10, $y + 5, $tag['width'] - 20, $tag['scale'], $red);
        }
        if ($loadImage !== null) {
            foreach ($layout['evidence'] as $slot) {
                try {
                    $photo = $loadImage($slot['url'], 'evidence');
                    try {
                        mw_share_card_photo($image, $photo, $slot['x'], $slot['y'], $slot['width'], $slot['height'], $red);
                    } finally {
                        imagedestroy($photo);
                    }
                } catch (RuntimeException $error) {
                    error_log('[share-evidence] Evidence image omitted: ' . $error->getMessage());
                }
            }
        }
        ob_start();
        try {
            if (!imagepng($image)) throw new RuntimeException('Cannot encode preview PNG.', 503);
            return ob_get_contents();
        } finally {
            ob_end_clean();
        }
    } finally {
        imagedestroy($image);
    }
}
