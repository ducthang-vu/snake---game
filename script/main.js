/********************
* GLOBAL VARIABLES  *
********************/
const audio_bleep =  document.getElementById('audio-bleep')
const audio_defeat = document.getElementById('audio-defeat')
const audio_success = document.getElementById('audio-success')

const canvas = document.getElementById('canvas')
const c = canvas.getContext('2d')

let game = null          // the current Game, or null before the first Play
let mouseListener = null // the click handler currently on the canvas
const BEST_SCORE_KEY = 'snake-best-score'
let bestScore = loadBest() // the best score, kept across visits when storage allows


/************************
* CLASSES and FUNCTIONS *
************************/

class Coord {
    static createRandom() {return new Coord(Math.random() * canvas.width | 0, Math.random() * canvas.height | 0)}

    constructor(x, y) {
        if (x >= canvas.width) this.x = x - canvas.width
        else if (x < 0) this.x =  x + canvas.width 
        else this.x = x

        if (y >= canvas.height) this.y = y - canvas.height
        else if (y < 0) this.y = y + canvas.height 
        else this.y = y
    }

    isEqual(other) {
        return other instanceof Coord ? this.x == other.x && this.y == other.y : -1 
    }

    go(direction, n=1) {
        switch (direction) {
            case 'up': 
                return new Coord(this.x, this.y - n)

            case 'down': 
                return new Coord(this.x, this.y + n)

            case 'right': 
                return new Coord(this.x + n, this.y)

            case 'left': 
                return new Coord(this.x - n, this.y)

            default: 
                throw 'parameter "' + direction + '" is not "up", "down", "right" or "left".'
        }
    }
}


class Snake {
    constructor(head) {
        this.head = head
        this.tail = [this.head.go('down'), this.head.go('down', 2), this.head.go('down', 3), this.head.go('down', 4)]
        this.nextMove = 'up'
    }

    set_nextMove(new_move) {
        if (this.head.go(new_move).isEqual(this.tail[0])) return false  //move illegal
        else {
            this.nextMove = new_move
            return true
        }
    }

    isIncluded(coord) {
        return this.tail.concat(this.head).some(x => x.isEqual(coord))
    }

    moveSnake(food=0) {
        const nextHead = this.head.go(this.nextMove)
        const eats = food instanceof Coord && nextHead.isEqual(food)

        // Unless the snake eats, its last segment leaves its cell on this same move,
        // so the head may enter that cell: only the rest of the body is in the way.
        const body = eats ? this.tail : this.tail.slice(0, -1)
        if (body.some(x => x.isEqual(nextHead))) return -1  //player loses

        this.tail.unshift(this.head)
        this.head = nextHead

        if (eats) return 1
        this.tail.pop()
        return 0
    }

    printSnake() {
        c.fillStyle = '#8b0000'
        c.fillRect(this.head.x, this.head.y, 1, 1)
        for (let coord of this.tail) {
            c.fillStyle = '#ffff00'
            c.fillRect(coord.x, coord.y, 1, 1)
        } 
    }
}


class Game {
    static speed_per_score(score) {return Math.max(60 - (score * 0.50), 10)}
    static speed_relax = 60
    static food_delay = 1000   // ms between eating and the next apple appearing
    static key_to_move = {w: 'up', d: 'right', a: 'left', s: 'down'}

    constructor() {
        this.level = parseInt($('input[name="level"]').filter(':checked').attr('value'))
        this.snake = new Snake(Coord.createRandom())
        this.food = 0   //0: no food, 1: waiting to respawn, Coord(x,y): active at the coordinates
        this.score = 0
        this.timerId = null
        this.over = false   // set when the snake dies: a finished game must not be resumed
        this.foodTimerId = null
    }

    enabling_Keyboard() {
        $(document).off("keydown.snake").on("keydown.snake", e => {
            if (Game.key_to_move[e.key]) this.snake.set_nextMove(Game.key_to_move[e.key])
        })
    }

    enabling_mouse() {
        if (mouseListener) canvas.removeEventListener("click", mouseListener)  // one listener, so restarts do not stack
        mouseListener = e => this.moveFromClick(e)
        canvas.addEventListener("click", mouseListener)
    }

    moveFromClick(e) {
        let canvasRect = canvas.getBoundingClientRect()
        let ratio = [canvasRect.width/canvas.width, canvasRect.height/canvas.height]

        let x = e.clientX - canvasRect.left
        let y = e.clientY - canvasRect.top

        let clickCoord = new Coord(x/ratio[0], y/ratio[1])

        //checking whether the snake is moving horizontally...
        if (this.snake.head.y == this.snake.tail[0].y) {
            if (clickCoord.y < this.snake.tail[0].y) {
                this.snake.set_nextMove("up")
            } else if (clickCoord.y > this.snake.tail[0].y + 1) {
                this.snake.set_nextMove("down")
            }
        } // or vertically
        else if (clickCoord.x < this.snake.tail[0].x) {
            this.snake.set_nextMove("left")
        } else if (clickCoord.x > this.snake.tail[0].x + 1) {
            this.snake.set_nextMove("right")
        }
    }

    addFood() {
        this.food = 1
        this.foodWaitLeft = Game.food_delay
        this.scheduleFood()
    }

    scheduleFood() {
        const createFood = () => {
            this.foodTimerId = null
            const freeCells = this.freeCells()
            if (freeCells.length == 0) return   // the snake fills the board: no apple can appear
            this.food = freeCells[Math.random() * freeCells.length | 0]
        }

        this.foodDueAt = Date.now() + this.foodWaitLeft
        this.foodTimerId = setTimeout(createFood, this.foodWaitLeft)
    }

    freeCells() {
        const cells = []
        for (let x = 0; x < canvas.width; x++) {
            for (let y = 0; y < canvas.height; y++) {
                const cell = new Coord(x, y)
                if (!this.snake.isIncluded(cell)) cells.push(cell)
            }
        }
        return cells
    }

    printFood() {
        if (!(this.food instanceof Coord)) return   // no apple on the board, or one waiting to respawn
        c.fillStyle = '#00FF00'    //green
        c.fillRect(this.food.x, this.food.y, 1, 1)
    }

    cycle() {
        let snakeMoveResult = this.snake.moveSnake(this.food) 
        if (snakeMoveResult == -1) this.endgame()   // player loses
        else {
            c.clearRect(0, 0, canvas.width, canvas.height)
            this.snake.printSnake()
            this.printFood()

            if (snakeMoveResult == 1) {
                this.score++
                audio_success.play()   // only eating an apple is a success
                this.stopCycles() 
                this.startCycles()
            }
        } 

        $('#score-display').text(this.score)
    }

    startInvervals() {
        this.timerId = setInterval(() => this.cycle(), (() => {
            return this.level ? Game.speed_per_score(this.score) : Game.speed_relax
        })())
        if (this.food === 1 && this.foodTimerId === null) this.scheduleFood()  // resume a pending respawn
    }

    stopInvervals() {
        clearInterval(this.timerId)
        this.timerId = null
        if (this.foodTimerId !== null) {   // keep the time still left on the respawn for resume
            this.foodWaitLeft = Math.max(0, this.foodDueAt - Date.now())
            clearTimeout(this.foodTimerId)
            this.foodTimerId = null
        }
    }

    startCycles() {
        this.addFood()
        this.startInvervals()
    }

    stopCycles() {
        this.food = 0
        this.stopInvervals()
    }

    endgame() {
        this.over = true
        $("#pause-btn").css("visibility", "hidden")  // a finished game has nothing to pause
        this.stopCycles() 
        recordBest(this.score)
        audio_defeat.play()
    }

    start() {
        $("#pause-btn").css("visibility", "visible")
        this.level ? $('#mode-display').text('Normal') : $('#mode-display').text('Relax') 
        audio_bleep.play()
        this.enabling_Keyboard()
        this.enabling_mouse()
        this.startCycles()
    }
}


function loadBest() {
    try {
        return parseInt(localStorage.getItem(BEST_SCORE_KEY)) || 0
    } catch {   // storage may be unavailable (blocked, or private browsing)
        return 0
    }
}


function showBest() {
    if (bestScore) $('#best-display').text(bestScore)
}


function recordBest(score) {
    if (score <= bestScore) return
    bestScore = score
    try {
        localStorage.setItem(BEST_SCORE_KEY, score)
    } catch {}  // without storage the best score lasts only until the page is closed
    showBest()
}


function resetAll() {
    if (game) {
        game.stopCycles()
        recordBest(game.score)
    }

    $('#pause-btn').removeClass('resume').text('Pause')   // a game paused before the restart must not leave "Resume"
    $('#score-display').text(0)
    c.clearRect(0, 0, canvas.width, canvas.height)
}


function activatePauseBtn() {
    try {
        if (game.over) return
        if (game.timerId) {
            $('#pause-btn').addClass('resume').text('Resume')
            game.stopInvervals()
        } else {
            $('#pause-btn').removeClass('resume').text('Pause')
            game.startInvervals()
        } 
    } catch {}  //if no game is active, do nothing
}


function switchVolume() {
    Array.from($('audio')).forEach(audio => audio.muted = !audio.muted)
    
    $('#volume-btn').children().toggleClass('fa-volume-up fa-volume-mute')
}


function activateMainMenu(btnInfo, btnOptions, btnClose) {
    activateMainMenu.isActiveSubMenu = 0    //0 = none, 1 = Info, 2 = Options    

    function showInfoMenu() {
        $('#main-menu').addClass('active')

        activateMainMenu.isActiveSubMenu = 1
        $('#options-menu').removeClass('active')
        $('#info-menu').addClass('active')
    }

    function showOptionMenu() {
        $('#main-menu').addClass('active')

        activateMainMenu.isActiveSubMenu = 2
        $('#info-menu').removeClass('active')
        $('#options-menu').addClass('active')
    }

    function hideMainMenu() {
        $('#main-menu').removeClass('active')

        activateMainMenu.isActiveSubMenu = 0
        $('#info-menu').removeClass('active')
        $('#options-menu').removeClass('active')
    }

    function activateInfoBtn() {
        activateMainMenu.isActiveSubMenu != 1 ? showInfoMenu() : hideMainMenu()
    }

    function activateOtionBtn() {
        activateMainMenu.isActiveSubMenu != 2 ? showOptionMenu() : hideMainMenu()
    }

    btnInfo.click(activateInfoBtn)
    btnOptions.click(activateOtionBtn)
    btnClose.click(hideMainMenu)
}


/**************
* MAIN SCRITP *
**************/
activateMainMenu($('#info-btn'), $('#options-btn'), $('#close-menu-btn'))
showBest()
$('#pause-btn').click(activatePauseBtn)
$('#volume-btn').click(switchVolume) 


$('#play-btn').click(()=> {
        resetAll()
        game = new Game
        game.start()
    }
)
