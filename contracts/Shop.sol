// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

contract Shop {

    enum State { Created, Paid, Confirmed, Delivered, Completed, Cancelled }

    address public immutable seller;
    uint256 public immutable price;

    string public itemName;
    address public buyer;
    address public courier;
    State public state;
    bool public paidOut;

    event Purchased(address indexed buyer, uint256 amount);
    event OrderCancelled(address indexed buyer, uint256 refund);
    event OrderConfirmed(address indexed courier);
    event Delivered(address indexed courier);
    event Received(address indexed buyer);
    event Withdrawn(address indexed seller, uint256 amount);

    modifier onlySeller() {
        require(msg.sender == seller, "Only seller");
        _;
    }

    modifier onlyBuyer() {
        require(msg.sender == buyer, "Only buyer");
        _;
    }

    modifier onlyCourier() {
        require(msg.sender == courier, "Only courier");
        _;
    }

    modifier inState(State expected) {
        require(state == expected, "Wrong state");
        _;
    }

    constructor(string memory _itemName, uint256 _price) {
        require(_price > 0, "Price must be positive");

        seller = msg.sender;
        itemName = _itemName;
        price = _price;
        //state numatytoji reiksme Created
    }

    function buy() external payable inState(State.Created) {
        require(msg.sender != seller, "Seller cannot buy");

        require(msg.value == price, "Wrong amount");

        buyer = msg.sender;
        state = State.Paid;
        emit Purchased(msg.sender, msg.value);
    }

    function cancel() external onlyBuyer inState(State.Paid) {
        state = State.Cancelled;

        (bool ok, ) = buyer.call{value: price}("");
        require(ok, "Transfer failed");

        emit OrderCancelled(buyer, price);
    }
    
    function confirmOrder(address _courier) external onlySeller inState(State.Paid) {
        require(_courier != address(0) && _courier != seller && _courier != buyer, 
        "Invalid courier");
        courier = _courier;
        state = State.Confirmed;
        emit OrderConfirmed(_courier);
    } 

    function markDelivered() external onlyCourier inState(State.Confirmed) {
        state = State.Delivered;
        emit Delivered(msg.sender);
    }

    function confirmReceived() external onlyBuyer inState(State.Delivered){
        state = State.Completed;
        emit Received(msg.sender);
    }

    function withdraw() external onlySeller inState(State.Completed) {
        require(!paidOut, "Already paid out");
        paidOut = true;

        (bool ok, ) = seller.call{value: price}("");
        require(ok, "Transfer failed");

        emit Withdrawn(seller, price);
    }


}